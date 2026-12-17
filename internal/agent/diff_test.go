package agent

import (
	"strconv"
	"strings"
	"testing"
)

func TestComputeUnifiedDiff_IdenticalContent(t *testing.T) {
	content := "hello\nworld\n"
	diff := computeUnifiedDiff(content, content, "test.txt")
	if diff != "" {
		t.Errorf("expected empty diff for identical content, got: %s", diff)
	}
}

func TestComputeUnifiedDiff_NewFile(t *testing.T) {
	diff := computeUnifiedDiff("", "line1\nline2\n", "new.txt")
	if diff == "" {
		t.Fatal("expected non-empty diff for new file")
	}
	if !strings.Contains(diff, "+line1") {
		t.Errorf("expected diff to contain +line1, got: %s", diff)
	}
	if !strings.Contains(diff, "+line2") {
		t.Errorf("expected diff to contain +line2, got: %s", diff)
	}
	if !strings.Contains(diff, "a/new.txt") {
		t.Errorf("expected diff to contain file label, got: %s", diff)
	}
}

func TestComputeUnifiedDiff_ModifiedContent(t *testing.T) {
	old := "line1\nline2\nline3\n"
	new := "line1\nmodified\nline3\n"
	diff := computeUnifiedDiff(old, new, "src/main.go")
	if diff == "" {
		t.Fatal("expected non-empty diff for modified content")
	}
	if !strings.Contains(diff, "-line2") {
		t.Errorf("expected diff to contain -line2, got: %s", diff)
	}
	if !strings.Contains(diff, "+modified") {
		t.Errorf("expected diff to contain +modified, got: %s", diff)
	}
	if !strings.Contains(diff, "a/src/main.go") {
		t.Errorf("expected diff to contain file label, got: %s", diff)
	}
}

func TestComputeUnifiedDiff_BinaryContent(t *testing.T) {
	if diff := computeUnifiedDiff("a\x00b\n", "a\x00c\n", "img.bin"); diff != "" {
		t.Errorf("expected empty diff for binary content, got: %s", diff)
	}
}

// The output is what diff -u --label a/<path> --label b/<path> prints, on
// every OS.
func TestComputeUnifiedDiff_Output(t *testing.T) {
	lines := func(from, to int, change map[int]string) string {
		var b strings.Builder
		for i := from; i <= to; i++ {
			if s, ok := change[i]; ok {
				b.WriteString(s)
				continue
			}
			b.WriteString("l" + strconv.Itoa(i) + "\n")
		}
		return b.String()
	}
	tests := []struct {
		name, old, new, want string
	}{
		{
			name: "no newline at end",
			old:  "a\nb\n",
			new:  "a\nc",
			want: "--- a/f.txt\n+++ b/f.txt\n@@ -1,2 +1,2 @@\n a\n-b\n+c\n\\ No newline at end of file\n",
		},
		{
			// The second hunk starts one line later in the new file.
			name: "second hunk after a hunk that adds a line",
			old:  lines(1, 20, nil),
			new:  lines(1, 20, map[int]string{2: "l2\nnew\n", 4: "c4\n", 18: "c18\n"}),
			want: "--- a/f.txt\n+++ b/f.txt\n" +
				"@@ -1,7 +1,8 @@\n l1\n l2\n+new\n l3\n-l4\n+c4\n l5\n l6\n l7\n" +
				"@@ -15,6 +16,6 @@\n l15\n l16\n l17\n-l18\n+c18\n l19\n l20\n",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := computeUnifiedDiff(tt.old, tt.new, "f.txt"); got != tt.want {
				t.Errorf("got:\n%s\nwant:\n%s", got, tt.want)
			}
		})
	}
}
