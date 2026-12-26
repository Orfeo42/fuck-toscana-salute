package webui

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"testing/fstest"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func builtFS() fstest.MapFS {
	return fstest.MapFS{
		"index.html":    {Data: []byte("<html>index</html>")},
		"assets/app.js": {Data: []byte("console.log(1)")},
	}
}

func TestHandler(t *testing.T) {
	t.Run("serves embedded assets with security headers", func(t *testing.T) {
		rec := httptest.NewRecorder()

		Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))

		assert.Contains(t, []int{http.StatusOK, http.StatusServiceUnavailable}, rec.Code)
		assert.Equal(t, "nosniff", rec.Header().Get("X-Content-Type-Options"))
		assert.NotEmpty(t, rec.Header().Get("Content-Security-Policy"))
	})
}

func TestHandlerFS(t *testing.T) {
	t.Run("serves index at root", func(t *testing.T) {
		rec := httptest.NewRecorder()

		handler(builtFS()).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))

		require.Equal(t, http.StatusOK, rec.Code)
		assert.Contains(t, rec.Body.String(), "index")
		assert.Equal(t, "no-store", rec.Header().Get("Cache-Control"))
	})

	t.Run("serves an asset", func(t *testing.T) {
		rec := httptest.NewRecorder()

		handler(builtFS()).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/assets/app.js", nil))

		require.Equal(t, http.StatusOK, rec.Code)
		assert.Equal(t, "console.log(1)", rec.Body.String())
		assert.Empty(t, rec.Header().Get("Cache-Control"))
	})

	t.Run("503 when index is missing", func(t *testing.T) {
		rec := httptest.NewRecorder()

		handler(fstest.MapFS{".gitkeep": {}}).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))

		assert.Equal(t, http.StatusServiceUnavailable, rec.Code)
		assert.Equal(t, "web UI not built: run \"just build\"\n", rec.Body.String())
	})

	t.Run("security headers on success", func(t *testing.T) {
		rec := httptest.NewRecorder()

		handler(builtFS()).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))

		assert.Equal(t, "nosniff", rec.Header().Get("X-Content-Type-Options"))
		assert.Equal(t, "strict-origin-when-cross-origin", rec.Header().Get("Referrer-Policy"))
		assert.Equal(t, csp, rec.Header().Get("Content-Security-Policy"))
		assert.Equal(t, "default-src 'self'; img-src 'self' data:; script-src 'self' https://apis.google.com https://accounts.google.com/gsi/client; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; frame-src 'self' https://docs.google.com https://accounts.google.com/gsi/; connect-src 'self' blob: https://accounts.google.com/gsi/; object-src 'self'", rec.Header().Get("Content-Security-Policy"))
	})

	t.Run("security headers on 503", func(t *testing.T) {
		rec := httptest.NewRecorder()

		handler(fstest.MapFS{}).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))

		assert.Equal(t, "nosniff", rec.Header().Get("X-Content-Type-Options"))
		assert.Equal(t, "strict-origin-when-cross-origin", rec.Header().Get("Referrer-Policy"))
		assert.Equal(t, csp, rec.Header().Get("Content-Security-Policy"))
	})
}
