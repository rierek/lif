//go:build windows

package agent

import (
	"fmt"
	"os/exec"
	"runtime"
	"sync"
	"unsafe"

	"golang.org/x/sys/windows"
)

// processJob is a Job Object that holds a process and everything it starts.
// Process.Kill ends only the process itself on Windows.
//
// The job misses some children: Windows starts apps from the Microsoft Store,
// such as the Store version of pwsh, outside their parent's job. trackChildren
// finds those by their parent PID.
type processJob struct {
	mu      sync.Mutex
	job     windows.Handle
	closed  bool
	tracked map[uint32]windows.Handle // by PID; an open handle keeps Windows from reusing the PID
}

// newProcessJob puts the started cmd in a new job. Children that cmd starts
// from then on join the job too, so call it right after cmd.Start.
func newProcessJob(cmd *exec.Cmd) (*processJob, error) {
	pid := uint32(cmd.Process.Pid)
	process, err := windows.OpenProcess(
		windows.PROCESS_SET_QUOTA|windows.PROCESS_TERMINATE|windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err != nil {
		return nil, fmt.Errorf("open process: %w", err)
	}

	job, err := windows.CreateJobObject(nil, nil)
	if err != nil {
		_ = windows.CloseHandle(process)
		return nil, fmt.Errorf("create job: %w", err)
	}

	info := windows.JOBOBJECT_EXTENDED_LIMIT_INFORMATION{
		BasicLimitInformation: windows.JOBOBJECT_BASIC_LIMIT_INFORMATION{
			LimitFlags: windows.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
		},
	}
	// The call takes info as a uintptr, which doesn't keep it in place.
	var pinner runtime.Pinner
	pinner.Pin(&info)
	defer pinner.Unpin()
	_, err = windows.SetInformationJobObject(job, windows.JobObjectExtendedLimitInformation,
		uintptr(unsafe.Pointer(&info)), uint32(unsafe.Sizeof(info)))
	if err == nil {
		err = windows.AssignProcessToJobObject(job, process)
	}
	if err != nil {
		_ = windows.CloseHandle(job)
		_ = windows.CloseHandle(process)
		return nil, fmt.Errorf("set up job: %w", err)
	}

	return &processJob{job: job, tracked: map[uint32]windows.Handle{pid: process}}, nil
}

// trackChildren records the processes that are running under the job's process,
// so that close can end them. Call it before the process gets a chance to exit:
// a child can't be traced back once the processes between them are gone.
func (j *processJob) trackChildren() {
	if j == nil {
		return
	}
	j.mu.Lock()
	defer j.mu.Unlock()
	if !j.closed {
		j.track()
	}
}

// close ends the job's process and everything under it. It is safe on a nil job
// and to call more than once.
func (j *processJob) close() {
	if j == nil {
		return
	}
	j.mu.Lock()
	defer j.mu.Unlock()
	if j.closed {
		return
	}
	j.closed = true

	j.track()
	_ = windows.CloseHandle(j.job) // the only handle, so KILL_ON_JOB_CLOSE applies
	for _, process := range j.tracked {
		_ = windows.TerminateProcess(process, 1)
		_ = windows.CloseHandle(process)
	}
}

// track adds the current descendants of the tracked processes. j.mu must be held.
func (j *processJob) track() {
	snapshot, err := windows.CreateToolhelp32Snapshot(windows.TH32CS_SNAPPROCESS, 0)
	if err != nil {
		return
	}
	defer func() { _ = windows.CloseHandle(snapshot) }()

	children := map[uint32][]uint32{}
	entry := windows.ProcessEntry32{Size: uint32(unsafe.Sizeof(windows.ProcessEntry32{}))}
	for err := windows.Process32First(snapshot, &entry); err == nil; err = windows.Process32Next(snapshot, &entry) {
		children[entry.ParentProcessID] = append(children[entry.ParentProcessID], entry.ProcessID)
	}

	queue := make([]uint32, 0, len(j.tracked))
	for pid := range j.tracked {
		queue = append(queue, pid)
	}
	for ; len(queue) > 0; queue = queue[1:] {
		parent := queue[0]
		for _, pid := range children[parent] {
			if _, ok := j.tracked[pid]; ok {
				continue
			}
			process, err := windows.OpenProcess(
				windows.PROCESS_TERMINATE|windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
			if err != nil {
				continue
			}
			// Since the snapshot, the child may have exited and Windows may have
			// given its PID to another process, so ask the opened process for its
			// parent. A process also keeps its parent's PID after the parent exits,
			// and that PID can be reused too: an older "child" is not ours.
			if !hasParent(process, parent) || !startedAfter(process, j.tracked[parent]) {
				_ = windows.CloseHandle(process)
				continue
			}
			j.tracked[pid] = process
			queue = append(queue, pid)
		}
	}
}

// hasParent reports whether the process with the given PID started process.
func hasParent(process windows.Handle, parent uint32) bool {
	var info windows.PROCESS_BASIC_INFORMATION
	err := windows.NtQueryInformationProcess(process, windows.ProcessBasicInformation,
		unsafe.Pointer(&info), uint32(unsafe.Sizeof(info)), nil)
	return err == nil && info.InheritedFromUniqueProcessId == uintptr(parent)
}

// startedAfter reports whether child started no earlier than parent.
func startedAfter(child, parent windows.Handle) bool {
	var childStart, parentStart, unused windows.Filetime
	if windows.GetProcessTimes(child, &childStart, &unused, &unused, &unused) != nil ||
		windows.GetProcessTimes(parent, &parentStart, &unused, &unused, &unused) != nil {
		return false
	}
	return childStart.Nanoseconds() >= parentStart.Nanoseconds()
}
