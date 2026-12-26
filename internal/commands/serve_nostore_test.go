package commands

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestNoStoreAPI(t *testing.T) {
	router := gin.New()
	router.Use(noStoreAPI)
	router.Any("/*path", func(c *gin.Context) { c.Status(http.StatusOK) })
	for path, want := range map[string]string{"/api/graphql": "no-store", "/api/devices": "no-store", "/assets/app.js": "", "/apiary": ""} {
		answer := httptest.NewRecorder()
		router.ServeHTTP(answer, httptest.NewRequest(http.MethodGet, path, nil))
		if got := answer.Header().Get("Cache-Control"); got != want {
			t.Errorf("%s: Cache-Control %q, want %q", path, got, want)
		}
	}
}
