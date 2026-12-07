routerAdd("GET", "/api", (e) => {
  return e.json(200, {
    service: "Bis.In API",
    status: "ok",
    docs: "/api/docs",
    health: "/api/health",
  })
})

routerAdd("GET", "/api/docs", (e) => {
  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Bis.In API - Dokumentasi</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css">
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    window.ui = SwaggerUIBundle({
      url: "/api/docs/openapi.yaml",
      dom_id: "#swagger-ui",
      persistAuthorization: true
    })
  </script>
</body>
</html>`
  return e.html(200, html)
})

routerAdd("GET", "/api/docs/", (e) => {
  return e.redirect(302, "/api/docs")
})

routerAdd("GET", "/api/docs/openapi.yaml", (e) => {
  const spec = toString($os.readFile(`${__hooks}/openapi.yaml`))
  e.response.header().set("Content-Type", "application/yaml; charset=utf-8")
  return e.string(200, spec)
})