package commands

import (
	"strings"

	"github.com/gin-gonic/gin"
)

// noStoreAPI keeps the answers of the API out of the browser cache: a phone
// that is removed afterwards keeps no item text on disk.
func noStoreAPI(c *gin.Context) {
	if strings.HasPrefix(c.Request.URL.Path, "/api/") {
		c.Header("Cache-Control", "no-store")
	}
	c.Next()
}
