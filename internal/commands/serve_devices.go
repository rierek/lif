package commands

import (
	"errors"
	"log"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/rierek/lif/internal/devices"
)

// deviceRow is a device as GET /api/devices shows it.
type deviceRow struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Manager   bool      `json:"manager"`
	Current   bool      `json:"current"` // the device that asks
	Connected bool      `json:"connected"`
	PairedAt  time.Time `json:"pairedAt"`
	LastUsed  time.Time `json:"lastUsed"`
}

// deviceList is the answer of GET /api/devices.
type deviceList struct {
	Access     string      `json:"access"` // "token", or "open" on a server without one
	CanManage  bool        `json:"canManage"`
	Persistent bool        `json:"persistent"` // the devices outlive the server process
	Devices    []deviceRow `json:"devices"`
}

// pairedDevice names the device that used the pairing code.
type pairedDevice struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// registerDevices adds the device list and the pairing code. They run behind
// the guards: a request without a sign-in, or from a page of a foreign origin,
// does not get here.
func registerDevices(router *gin.Engine, access serveAccess) {
	s := access.signIn
	if s == nil {
		router.GET("/api/devices", func(c *gin.Context) {
			c.JSON(http.StatusOK, deviceList{Access: "open", Devices: []deviceRow{}})
		})
		none := func(c *gin.Context) {
			deny(c, http.StatusForbidden, "lif-serve: this server runs without an access token, so it has no devices. Start it with --public-url <url> or --require-token.")
		}
		router.DELETE("/api/devices/:id", none)
		router.Any("/api/pairing-code", none)
		return
	}
	router.GET("/api/devices", s.listDevices)
	router.DELETE("/api/devices/:id", s.removeDevice)

	code := router.Group("/api/pairing-code", managersOnly)
	code.POST("", func(c *gin.Context) { s.createCode(c, access.deviceAddress()) })
	code.GET("", s.codeState)
	code.DELETE("", func(c *gin.Context) {
		s.pairing.Cancel()
		c.Status(http.StatusNoContent)
	})
}

// managersOnly refuses a paired device: a stolen phone must not let in a
// second one that outlives its removal.
func managersOnly(c *gin.Context) {
	if who, _ := callerOf(c); !who.manager() {
		deny(c, http.StatusForbidden, "lif-serve: devices are managed on the computer that signed in with the access token")
		return
	}
	c.Next()
}

func (s *signIn) listDevices(c *gin.Context) {
	who, _ := callerOf(c)
	list := deviceList{Access: "token", CanManage: who.manager(), Persistent: s.devices.Persistent(), Devices: []deviceRow{}}
	for _, d := range s.devices.List() {
		current := d.ID == who.device.ID
		if !current && !who.manager() {
			continue
		}
		list.Devices = append(list.Devices, deviceRow{
			ID: d.ID, Name: d.Name, Manager: d.Manager, Current: current, Connected: d.Connected,
			PairedAt: d.Created, LastUsed: d.LastUsed,
		})
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(http.StatusOK, list)
}

func (s *signIn) removeDevice(c *gin.Context) {
	who, _ := callerOf(c)
	id := c.Param("id")
	own := id == who.device.ID
	if !own && !who.manager() {
		managersOnly(c)
		return
	}
	switch err := s.devices.Remove(id); {
	case errors.Is(err, devices.ErrUnknown):
		deny(c, http.StatusNotFound, "lif-serve: no such device")
	case err != nil:
		log.Printf("[lif] warning: a device was not removed: %v", err)
		deny(c, http.StatusInternalServerError, "lif-serve: the device was not removed; the server log has the reason. It is still signed in.")
	default:
		// A code the removed device had asked for would let it in again.
		if state, _ := s.pairing.State(); state == devices.PairingWaiting {
			s.pairing.Cancel()
		}
		if own {
			s.writeCookie(c, s.cookie, "", s.path, -1)
		}
		c.Status(http.StatusNoContent)
	}
}

// createCode answers with a new pairing code and, when the server knows the
// address a phone reaches it under, the link that carries the code.
func (s *signIn) createCode(c *gin.Context, address string) {
	code, expires, err := s.pairing.Create()
	if err != nil {
		log.Printf("[lif] warning: no pairing code: %v", err)
		deny(c, http.StatusInternalServerError, "lif-serve: no pairing code could be made")
		return
	}
	link := ""
	if address != "" {
		link = address + signInPath + "?code=" + url.QueryEscape(code)
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(http.StatusCreated, gin.H{"code": code, "url": link, "expires": expires.UTC().Format(time.RFC3339)})
}

func (s *signIn) codeState(c *gin.Context) {
	state, device := s.pairing.State()
	answer := gin.H{"state": state}
	if state == devices.PairingUsed {
		answer["device"] = pairedDevice{ID: device.ID, Name: device.Name}
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(http.StatusOK, answer)
}

// deviceAddress is the address another device opens the server under: the
// public URL, else that of a listener beyond loopback. It is empty when the
// server cannot know it, as behind a proxy that only --require-token announced.
func (a serveAccess) deviceAddress() string {
	if a.publicBase != "" || a.loopback {
		return a.publicBase
	}
	interfaceAddrs, _ := net.InterfaceAddrs()
	host := a.networkHost(interfaceAddrs)
	if host == "localhost" {
		return ""
	}
	return a.scheme + "://" + net.JoinHostPort(host, strconv.Itoa(a.addr.Port))
}
