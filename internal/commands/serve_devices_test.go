package commands

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	coderws "github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
)

// devices reads GET /api/devices as the browser sees it.
func (b *browser) devices(t *testing.T) deviceList {
	t.Helper()
	a := b.send(t, "GET", "/api/devices", nil)
	var list deviceList
	if err := json.Unmarshal([]byte(a.body), &list); err != nil || a.status != 200 || a.header.Get("Cache-Control") != "no-store" {
		t.Fatalf("GET /api/devices: status %d, %s (%v)", a.status, a.body, err)
	}
	return list
}

func (l deviceList) row(t *testing.T, name string) deviceRow {
	t.Helper()
	for _, d := range l.Devices {
		if d.Name == name {
			return d
		}
	}
	t.Fatalf("no device %q in %+v", name, l.Devices)
	return deviceRow{}
}

// A manager sees and removes every device, a paired one itself alone.
func TestServeDeviceList(t *testing.T) {
	p := startTokenServer(t)
	mac, phone, tablet := p.manager(t, "Mac"), p.phone(t, "Phone"), p.phone(t, "Tablet")

	list := mac.devices(t)
	if list.Access != "token" || !list.CanManage || !list.Persistent || len(list.Devices) != 3 {
		t.Fatalf("the list of a manager: %+v", list)
	}
	own, other := list.row(t, "Mac"), list.row(t, "Phone")
	if !own.Current || !own.Manager || other.Current || other.Manager || other.Connected || time.Since(other.PairedAt) > time.Minute || time.Since(other.LastUsed) > time.Minute {
		t.Errorf("rows %+v and %+v", own, other)
	}
	if list := phone.devices(t); list.CanManage || len(list.Devices) != 1 || list.Devices[0].Name != "Phone" || !list.Devices[0].Current {
		t.Errorf("the list of a paired device: %+v, want itself only", list)
	}

	if a := phone.send(t, "DELETE", "/api/devices/"+own.ID, nil); a.status != 403 {
		t.Errorf("a paired device removes the manager: status %d, want 403", a.status)
	}
	if a := phone.send(t, "DELETE", "/api/devices/unknown", nil); a.status != 403 {
		t.Errorf("a paired device asks for an unknown one: status %d, want 403", a.status)
	}
	if a := mac.send(t, "DELETE", "/api/devices/unknown", nil); a.status != 404 {
		t.Errorf("an unknown device: status %d, want 404", a.status)
	}
	if a := phone.send(t, "DELETE", "/api/devices/"+other.ID, nil); a.status != 204 || phone.session(t) != "" {
		t.Errorf("a device removes itself: status %d, cookie %q; want 204 and no cookie", a.status, phone.session(t))
	}
	if a := mac.send(t, "DELETE", "/api/devices/"+list.row(t, "Tablet").ID, nil); a.status != 204 {
		t.Errorf("the manager removes a device: status %d, want 204", a.status)
	}
	if a := tablet.send(t, "GET", "/api/devices", nil); a.status != 401 {
		t.Errorf("the removed device: status %d, want 401", a.status)
	}
	if list := mac.devices(t); len(list.Devices) != 1 {
		t.Errorf("devices left: %+v, want the manager", list.Devices)
	}
}

// A manager that is locked out cannot come back with a code it asked for
// before.
func TestServeRemovalEndsTheWaitingCode(t *testing.T) {
	p := startTokenServer(t)
	mac, stolen := p.manager(t, "Mac"), p.manager(t, "Stolen")
	var pairing struct{ Code string }
	if err := json.Unmarshal([]byte(stolen.send(t, "POST", "/api/pairing-code", nil).body), &pairing); err != nil {
		t.Fatal(err)
	}
	phone := p.manager(t, "Phone")
	if a := phone.send(t, "DELETE", "/api/devices/"+mac.devices(t).row(t, "Phone").ID, nil); a.status != 204 {
		t.Fatalf("DELETE: status %d", a.status)
	}
	if _, state, _ := p.do(t, "GET", "/api/pairing-code", heldToken, "", ""); state != `{"state":"waiting"}` {
		t.Errorf("the code after the removal of another device: %s, want it waiting", state)
	}
	if a := mac.send(t, "DELETE", "/api/devices/"+mac.devices(t).row(t, "Stolen").ID, nil); a.status != 204 {
		t.Fatalf("DELETE: status %d", a.status)
	}
	if a := stolen.signIn(t, pairing.Code, "Stolen"); a.status != 401 {
		t.Errorf("the code of the removed manager: status %d, want 401", a.status)
	}
}

// With a random token the list says that it ends with the server.
func TestServeRandomTokenKeepsNoDevices(t *testing.T) {
	p := startServeProcess(t, "--require-token")
	b := newBrowser(p.url(""))
	b.signIn(t, p.token, "Mac").follow(t)
	if list := b.devices(t); list.Persistent || len(list.Devices) != 1 {
		t.Errorf("list %+v, want one device that is not kept", list)
	}
	if files, _ := filepath.Glob(filepath.Join(p.home, ".lif", "devices", "*")); len(files) != 0 {
		t.Errorf("a device file for a random token: %v", files)
	}
}

func TestServePairingCode(t *testing.T) {
	p := startTokenServer(t, "--public-url", "https://box.example.ts.net:8490/lif")
	// The cookie of an https server does not travel over the plain test address.
	state := func(want string) {
		t.Helper()
		if status, body, _ := p.do(t, "GET", "/api/pairing-code", heldToken, "", ""); status != 200 || body != want {
			t.Errorf("GET /api/pairing-code: status %d, %s; want %s", status, body, want)
		}
	}
	state(`{"state":"none"}`)

	status, body, header := p.do(t, "POST", "/api/pairing-code", heldToken, "", "")
	var answer struct {
		Code, URL string
		Expires   time.Time
		ExpiresIn int
	}
	if err := json.Unmarshal([]byte(body), &answer); err != nil || status != 201 || header.Get("Cache-Control") != "no-store" {
		t.Fatalf("POST /api/pairing-code: status %d, %s (%v)", status, body, err)
	}
	if want := "https://box.example.ts.net:8490/lif/signin?code=" + answer.Code; answer.URL != want {
		t.Errorf("url %q, want %q", answer.URL, want)
	}
	if left := time.Until(answer.Expires); left < 4*time.Minute || left > 5*time.Minute {
		t.Errorf("the code is valid for %v, want five minutes", left)
	}
	if answer.ExpiresIn < 240 || answer.ExpiresIn > 300 {
		t.Errorf("expiresIn %d seconds, want five minutes", answer.ExpiresIn)
	}
	state(`{"state":"waiting"}`)

	b := newBrowser(p.url(""))
	done := b.signIn(t, answer.Code, "Erik's iPhone")
	done.follow(t)
	if cookie := done.header.Get("Set-Cookie"); !strings.Contains(cookie, "; Secure") || !strings.Contains(cookie, "; Path=/;") {
		t.Errorf("Set-Cookie %q, want Secure and the path under the address of the listener", cookie)
	}
	_, list, _ := p.do(t, "GET", "/api/devices", heldToken, "", "")
	var devices deviceList
	if err := json.Unmarshal([]byte(list), &devices); err != nil {
		t.Fatal(err)
	}
	state(fmt.Sprintf(`{"device":{"id":"%s","name":"Erik's iPhone"},"state":"used"}`, devices.row(t, "Erik's iPhone").ID))

	code := p.pairingCode(t)
	if status, _, _ := p.do(t, "DELETE", "/api/pairing-code", heldToken, "", ""); status != 204 {
		t.Errorf("DELETE /api/pairing-code: status %d, want 204", status)
	}
	state(`{"state":"none"}`)
	if a := b.signIn(t, code, ""); a.status != 401 {
		t.Errorf("a code whose dialog was closed: status %d, want 401", a.status)
	}

	guess := fmt.Sprintf("%08d", (atoi(p.pairingCode(t))+1)%100_000_000)
	for range 5 {
		b.signIn(t, guess, "")
	}
	state(`{"state":"locked"}`)
}

func TestDeviceAddress(t *testing.T) {
	for _, tt := range []struct {
		ip   string
		opts serveOptions
		want string
	}{
		{"127.0.0.1", serveOptions{publicURL: mustPublicURL(t, "https://box.example/lif/")}, "https://box.example/lif"},
		{"127.0.0.1", serveOptions{requireToken: true}, ""}, // a proxy the server knows no address of
		{"192.168.1.50", serveOptions{}, "http://192.168.1.50:8080"},
		{"100.64.0.7", serveOptions{tailnetName: "box.example.ts.net"}, "http://box.example.ts.net:8080"},
		{"192.168.1.50", serveOptions{tlsCert: "c.pem", tlsKey: "k.pem"}, "https://192.168.1.50:8080"},
	} {
		if got := mustAccessOpts(t, tt.ip, tt.opts).deviceAddress(); got != tt.want {
			t.Errorf("%s %+v: %q, want %q", tt.ip, tt.opts, got, tt.want)
		}
	}
}

// Removing a device closes its sockets within a second and leaves those of the
// others open.
func TestServeRemovalEndsTheSockets(t *testing.T) {
	t.Setenv("SHELL", "/bin/sh")
	p := startServeProcess(t, append(tokenArgs(t, heldToken), "--allow-remote-terminal")...)
	p.token = tokenLine.FindStringSubmatch(p.log)[1]
	signIn := func(name string) *browser {
		b := newBrowser(p.url(""))
		b.signIn(t, p.token, name).follow(t)
		return b
	}
	mac, phone := signIn("Mac"), signIn("Phone")

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	open := func(b *browser, path string, first any) *coderws.Conn {
		t.Helper()
		conn, _, err := p.dialSession(t, path, b.session(t))
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { conn.CloseNow() })
		if err := wsjson.Write(ctx, conn, first); err != nil {
			t.Fatal(err)
		}
		if _, _, err := conn.Read(ctx); err != nil { // the ack, or the prompt of the shell
			t.Fatalf("%s: %v", path, err)
		}
		return conn
	}
	hello := map[string]string{"type": "connection_init"}
	shell := map[string]any{"type": "init", "sessionId": "__central__", "cols": 80, "rows": 24}
	macFeed := open(mac, "/api/graphql", hello)
	sockets := map[string]*coderws.Conn{"GraphQL": open(phone, "/api/graphql", hello), "terminal": open(phone, "/api/terminal", shell)}
	// Clients that never answer the close, with every form of the handshake the
	// WebSocket libraries accept.
	silent := map[string]net.Conn{}
	for _, path := range []string{"/api/graphql", "/api/terminal"} {
		for _, handshake := range []string{
			"Connection: Upgrade\r\nUpgrade: websocket\r\n",
			"Connection: keep-alive\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n",
			"Connection: Upgrade\r\nUpgrade: websocket, x\r\n",
		} {
			silent[fmt.Sprintf("%s %q", path, handshake)] = p.silentSocket(t, path, handshake, phone.session(t))
		}
	}

	row := mac.devices(t).row(t, "Phone")
	if !row.Connected {
		t.Error("a device with open sockets is not connected")
	}
	start := time.Now()
	if a := mac.send(t, "DELETE", "/api/devices/"+row.ID, nil); a.status != 204 {
		t.Fatalf("DELETE: status %d", a.status)
	}
	for name, conn := range sockets {
		var err error
		for err == nil {
			_, _, err = conn.Read(ctx)
		}
		if took := time.Since(start); took > time.Second || ctx.Err() != nil {
			t.Errorf("the %s socket closed after %v (%v), want within a second", name, took, err)
		}
	}
	for name, conn := range silent {
		_ = conn.SetReadDeadline(start.Add(2 * time.Second))
		if _, err := io.Copy(io.Discard, conn); err != nil || time.Since(start) > time.Second {
			t.Errorf("the silent socket %s: %v after %v, want its end within a second", name, err, time.Since(start))
		}
	}
	if a := phone.send(t, "GET", "/api/devices", nil); a.status != 401 {
		t.Errorf("the next request of the removed device: status %d, want 401", a.status)
	}
	if conn, _, err := p.dialSession(t, "/api/graphql", phone.session(t)); err == nil {
		conn.CloseNow()
		t.Error("the removed device opened a new socket")
	}

	if err := wsjson.Write(ctx, macFeed, map[string]string{"type": "ping"}); err != nil {
		t.Fatal(err)
	}
	for {
		var m struct{ Type string }
		if err := wsjson.Read(ctx, macFeed, &m); err != nil {
			t.Fatalf("the socket of the other device: %v", err)
		}
		if m.Type == "pong" {
			break
		}
	}
}

// A removed device whose client keeps the connection open starts nothing more:
// a change it sends right after the removal is not made.
func TestServeRemovedDeviceStartsNoOperation(t *testing.T) {
	p := startTokenServer(t)
	phone := p.phone(t, "Phone")
	conn := p.silentSocket(t, "/api/graphql", "Connection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Protocol: graphql-transport-ws\r\n", phone.session(t))
	send := func(text string) { sendFrame(t, conn, text) }
	create := func(id, title string) {
		t.Helper()
		send(`{"id":"` + id + `","type":"subscribe","payload":{"query":"mutation { createItem(input: {title: \"` + title + `\"}) { id } }"}}`)
	}
	items := func() string {
		_, body, _ := p.do(t, "POST", "/api/graphql", heldToken, "", `{"query":"{ items { title } }"}`)
		return body
	}
	send(`{"type":"connection_init"}`)
	create("1", "Before")
	for deadline := time.Now().Add(5 * time.Second); !strings.Contains(items(), "Before"); {
		if time.Now().After(deadline) {
			t.Fatal("the socket does not work before the removal, so the test shows nothing")
		}
		time.Sleep(20 * time.Millisecond)
	}

	id := phone.devices(t).row(t, "Phone").ID
	if status, _, _ := p.do(t, "DELETE", "/api/devices/"+id, heldToken, "", ""); status != 204 {
		t.Fatalf("DELETE: status %d", status)
	}
	create("2", "After")
	_ = conn.SetReadDeadline(time.Now().Add(5 * time.Second))
	_, _ = io.Copy(io.Discard, conn) // until the server cuts the connection
	if got := items(); strings.Contains(got, "After") {
		t.Errorf("items %s: the removed device made a change", got)
	}
}

// sendFrame sends a text frame of a client, with the mask 0.
func sendFrame(t *testing.T, conn net.Conn, text string) {
	t.Helper()
	frame := []byte{0x81, 0x80 | 126, byte(len(text) >> 8), byte(len(text)), 0, 0, 0, 0}
	if _, err := conn.Write(append(frame, text...)); err != nil {
		t.Fatal(err)
	}
}

// What a removed device types into its open terminal does not reach the shell.
func TestServeRemovedDeviceTypesNothing(t *testing.T) {
	t.Setenv("SHELL", "/bin/sh")
	p := startServeProcess(t, append(tokenArgs(t, heldToken), "--allow-remote-terminal")...)
	p.token = tokenLine.FindStringSubmatch(p.log)[1]
	phone := newBrowser(p.url(""))
	phone.signIn(t, p.token, "Phone").follow(t)
	id := phone.devices(t).row(t, "Phone").ID
	conn := p.silentSocket(t, "/api/terminal", "Connection: Upgrade\r\nUpgrade: websocket\r\n", phone.session(t))
	run := func(command string) { sendFrame(t, conn, `{"type":"input","data":"`+command+`\n"}`) }
	made := func(name string) bool {
		_, err := os.Stat(filepath.Join(p.project, name))
		return err == nil
	}
	sendFrame(t, conn, `{"type":"init","sessionId":"__central__","cols":80,"rows":24}`)
	run("touch before")
	for deadline := time.Now().Add(10 * time.Second); !made("before"); time.Sleep(20 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatal("the terminal does not work before the removal, so the test shows nothing")
		}
	}

	if status, _, _ := p.do(t, "DELETE", "/api/devices/"+id, p.token, "", ""); status != 204 {
		t.Fatalf("DELETE: status %d", status)
	}
	// The write may fail: the server may have closed the connection already.
	text := `{"type":"input","data":"touch after\n"}`
	_, _ = conn.Write(append([]byte{0x81, 0x80 | byte(len(text)), 0, 0, 0, 0}, text...))
	time.Sleep(700 * time.Millisecond) // longer than endedSocketGrace, which would let it through
	if made("after") {
		t.Error("the shell ran a command the removed device sent")
	}
}

// Requests of strangers that look like a WebSocket take no place of one.
func TestServeStrangersTakeNoSocketSlot(t *testing.T) {
	p := startTokenServer(t)
	for range maxWebSocketConnections {
		conn, err := net.DialTimeout("tcp", p.host, 5*time.Second)
		if err != nil {
			t.Fatal(err)
		}
		defer conn.Close()
		// A form that never ends.
		fmt.Fprintf(conn, "POST /signin HTTP/1.1\r\nHost: %s\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nContent-Type: application/x-www-form-urlencoded\r\nContent-Length: 100\r\n\r\ncode=", p.host)
	}
	time.Sleep(200 * time.Millisecond) // the server has read them all
	conn, resp, err := p.dialSession(t, "/api/graphql", p.manager(t, "Mac").session(t))
	if err != nil {
		t.Fatalf("a signed-in socket: %v (%v)", err, resp)
	}
	conn.CloseNow()
}

// silentSocket opens a WebSocket by hand and never answers a frame. handshake
// are its Connection and Upgrade lines.
func (p *serveProcess) silentSocket(t *testing.T, path, handshake, session string) net.Conn {
	t.Helper()
	conn, err := net.DialTimeout("tcp", p.host, 5*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { conn.Close() })
	fmt.Fprintf(conn, "GET %s HTTP/1.1\r\nHost: %s\r\nOrigin: http://%s\r\nCookie: %s\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n%s\r\n", path, p.host, p.host, session, handshake)
	resp, err := http.ReadResponse(bufio.NewReader(conn), nil)
	if err != nil || resp.StatusCode != http.StatusSwitchingProtocols {
		t.Fatalf("WebSocket by hand: %v %v", resp, err)
	}
	return conn
}

// When the file cannot be written, a removal and a sign-out change nothing and
// say so.
func TestServeRemovalThatCannotBeSaved(t *testing.T) {
	if runtime.GOOS == "windows" || os.Getuid() == 0 {
		t.Skip("needs a folder this user cannot write to")
	}
	p := startTokenServer(t)
	mac, phone := p.manager(t, "Mac"), p.phone(t, "Phone")
	id := mac.devices(t).row(t, "Phone").ID
	dir := filepath.Dir(p.deviceFile(t))
	if err := os.Chmod(dir, 0o500); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(dir, 0o700) })

	if a := mac.send(t, "DELETE", "/api/devices/"+id, nil); a.status != 500 || !strings.Contains(a.body, "still signed in") || strings.Contains(a.body, dir) {
		t.Errorf("DELETE: status %d, %s; want 500 that says so", a.status, a.body)
	}
	if a := phone.send(t, "POST", "/signout", nil); a.status != 500 {
		t.Errorf("sign-out: status %d, want 500", a.status)
	}
	if list := phone.devices(t); len(list.Devices) != 1 {
		t.Errorf("the device after the failed removal: %+v, want it signed in", list)
	}
}
