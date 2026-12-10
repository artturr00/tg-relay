// Релей Telegram Bot API для Render (постоянный процесс, не функция).
// Телефон зовёт: https://<адрес>.onrender.com/<СЕКРЕТ>/bot<ТОКЕН>/<метод>
// Релей переписывает путь в /bot<ТОКЕН>/<метод> и ходит в api.telegram.org.
// Ничего не хранит и не логирует тело; файлы и long-poll идут потоком.

const http = require("http");
const https = require("https");

const PORT = process.env.PORT || 10000;
const SECRET = "raa875c998e50220d";

const DROP = new Set([
  "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
  "te", "trailer", "transfer-encoding", "upgrade", "host",
]);

function apiPath(rawUrl) {
  const q = rawUrl.indexOf("?");
  let path = q === -1 ? rawUrl : rawUrl.slice(0, q);
  const query = q === -1 ? "" : rawUrl.slice(q);
  if (!path.startsWith("/")) path = "/" + path;

  const pref = "/" + SECRET;
  if (!path.startsWith(pref + "/")) return null;
  path = path.slice(pref.length);

  if (!path.startsWith("/bot")) return null;
  return { path, query };
}

const server = http.createServer((req, res) => {
  const got = apiPath(req.url || "/");

  // GET /  -> проверка живости
  if (!got) {
    res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
    return res.end("relay ok\n");
  }

  const headers = {};
  for (const k of Object.keys(req.headers)) {
    if (!DROP.has(k.toLowerCase())) headers[k] = req.headers[k];
  }
  headers["host"] = "api.telegram.org";

  const up = https.request(
    {
      host: "api.telegram.org",
      port: 443,
      method: req.method,
      path: got.path + got.query,
      headers,
      servername: "api.telegram.org",
    },
    (ur) => {
      res.writeHead(ur.statusCode || 502, ur.headers);
      ur.pipe(res);
    }
  );

  up.on("error", (e) => {
    console.error("upstream:", e.message);
    if (!res.headersSent) {
      res.writeHead(502, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: false, description: "relay: " + e.message }));
    } else {
      res.end();
    }
  });

  res.on("close", () => up.destroy());
  req.pipe(up);
});

// 24/7 long-poll: никаких таймаутов на запрос
server.requestTimeout = 0;
server.headersTimeout = 0;
server.keepAliveTimeout = 65000;
server.timeout = 0;

server.listen(PORT, () => console.log("relay up on " + PORT));
