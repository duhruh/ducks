package main

import (
	"encoding/base64"
	"encoding/json"
	"flag"
	"fmt"
	"html/template"
	"log"
	"net/http"
	"os"
	"strings"

	"github.com/duhruh/ducks/backend/pkg/email"
)

type previewItem struct {
	ID      string `json:"id"`
	Label   string `json:"label"`
	From    string `json:"from"`
	To      string `json:"to"`
	Subject string `json:"subject"`
	HTML    string `json:"html"`
	Text    string `json:"text"`
}

func buildPreviewPage() ([]byte, error) {
	iconDataURI := "data:image/png;base64," + base64.StdEncoding.EncodeToString(email.DucksIconPNG)

	vSubj, vHTML, vText := email.RenderVerifyEmail(
		"duhruh",
		"https://ducks-duhruh.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=demo-preview-token-12345",
	)
	rSubj, rHTML, rText := email.RenderPasswordReset(
		"duhruh@example.com",
		"https://ducks-duhruh.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=demo-preview-token-67890",
	)

	items := []previewItem{
		{
			ID:      "verify",
			Label:   "Verify Email",
			From:    "Ducks <noreply@mail.ducks.duhruh.dev>",
			To:      "duhruh@example.com",
			Subject: vSubj,
			HTML:    strings.ReplaceAll(vHTML, email.DucksIconPublicURL, iconDataURI),
			Text:    vText,
		},
		{
			ID:      "reset",
			Label:   "Reset Password",
			From:    "Ducks <noreply@mail.ducks.duhruh.dev>",
			To:      "duhruh@example.com",
			Subject: rSubj,
			HTML:    strings.ReplaceAll(rHTML, email.DucksIconPublicURL, iconDataURI),
			Text:    rText,
		},
	}

	itemsJSON, err := json.Marshal(items)
	if err != nil {
		return nil, err
	}

	var buf strings.Builder
	err = pageTmpl.Execute(&buf, map[string]any{
		"AvatarURI": template.URL(iconDataURI),
		"ItemsJSON": template.JS(itemsJSON),
	})
	if err != nil {
		return nil, err
	}
	return []byte(buf.String()), nil
}

var pageTmpl = template.Must(template.New("preview").Parse(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Ducks Email Preview</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: #080d18;
      color: #e2e8f0;
      min-height: 100vh;
    }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 20px;
      background: #0f172a;
      border-bottom: 1px solid #1e293b;
    }
    .group { display: flex; align-items: center; gap: 8px; }
    .title { font-weight: 800; letter-spacing: 0.08em; color: #ffd43b; margin-right: 12px; }
    button {
      cursor: pointer;
      border: 1px solid #334155;
      background: #1e293b;
      color: #cbd5e1;
      padding: 7px 14px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
    }
    button.active {
      background: #2979ff;
      border-color: #60a5fa;
      color: #ffffff;
    }
    .shell {
      max-width: 900px;
      margin: 24px auto;
      padding: 0 16px 32px;
    }
    .inbox-card {
      background: #141f35;
      border: 1px solid #263554;
      border-radius: 14px;
      overflow: hidden;
    }
    .inbox-meta {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 16px 20px;
      border-bottom: 1px solid #22304d;
      background: #10192c;
    }
    .avatar {
      width: 42px;
      height: 42px;
      border-radius: 50%;
      border: 1px solid #ffd43b;
      flex-shrink: 0;
    }
    .subject { font-size: 16px; font-weight: 700; color: #f8fafc; margin-bottom: 2px; }
    .addr { font-size: 13px; color: #94a3b8; }
    .stage {
      display: flex;
      justify-content: center;
      padding: 20px;
      background: #0c1322;
    }
    iframe {
      border: 1px solid #263554;
      border-radius: 10px;
      background: #0c1322;
      height: 620px;
      width: 640px;
      transition: width 150ms ease;
    }
    pre {
      margin: 0;
      width: 100%;
      max-width: 640px;
      padding: 20px;
      white-space: pre-wrap;
      word-break: break-word;
      background: #0f172a;
      border: 1px solid #263554;
      border-radius: 10px;
      color: #e2e8f0;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 13px;
      line-height: 1.6;
    }
    .hidden { display: none; }
  </style>
</head>
<body>
  <div class="toolbar">
    <div class="group">
      <span class="title">DUCKS EMAIL PREVIEW</span>
      <span id="tabs" class="group"></span>
    </div>
    <div class="group">
      <button id="btn-html" class="active" onclick="setFormat('html')">HTML</button>
      <button id="btn-text" onclick="setFormat('text')">Plain Text</button>
      <button id="btn-desktop" class="active" onclick="setWidth('640px')">Desktop</button>
      <button id="btn-mobile" onclick="setWidth('375px')">Mobile</button>
    </div>
  </div>
  <div class="shell">
    <div class="inbox-card">
      <div class="inbox-meta">
        <img class="avatar" src="{{.AvatarURI}}" alt="Ducks" />
        <div>
          <div id="subject" class="subject"></div>
          <div id="addr" class="addr"></div>
        </div>
      </div>
      <div class="stage">
        <iframe id="frame" sandbox=""></iframe>
        <pre id="plain" class="hidden"></pre>
      </div>
    </div>
  </div>
  <script>
    const ITEMS = {{.ItemsJSON}};
    let current = ITEMS[0].id;
    let format = 'html';
    let frameWidth = '640px';

    function render() {
      const item = ITEMS.find(i => i.id === current) || ITEMS[0];
      document.getElementById('subject').textContent = item.subject;
      document.getElementById('addr').textContent = 'From: ' + item.from + '  ·  To: ' + item.to;

      const tabs = document.getElementById('tabs');
      tabs.innerHTML = '';
      for (const it of ITEMS) {
        const b = document.createElement('button');
        b.textContent = it.label;
        if (it.id === current) b.className = 'active';
        b.onclick = () => { current = it.id; render(); };
        tabs.appendChild(b);
      }

      const frame = document.getElementById('frame');
      const plain = document.getElementById('plain');
      frame.style.width = frameWidth;
      plain.style.maxWidth = frameWidth;
      frame.srcdoc = item.html;
      plain.textContent = item.text;

      frame.classList.toggle('hidden', format !== 'html');
      plain.classList.toggle('hidden', format !== 'text');
      document.getElementById('btn-html').classList.toggle('active', format === 'html');
      document.getElementById('btn-text').classList.toggle('active', format === 'text');
      document.getElementById('btn-desktop').classList.toggle('active', frameWidth === '640px');
      document.getElementById('btn-mobile').classList.toggle('active', frameWidth === '375px');
    }

    function setFormat(f) { format = f; render(); }
    function setWidth(w) { frameWidth = w; render(); }
    render();
  </script>
</body>
</html>
`))

func main() {
	port := flag.Int("port", 8765, "local port for the interactive email preview server")
	outPath := flag.String("out", "", "optional file path to write the standalone HTML preview and exit")
	flag.Parse()

	page, err := buildPreviewPage()
	if err != nil {
		log.Fatalf("build email preview: %v", err)
	}

	if *outPath != "" {
		if err := os.WriteFile(*outPath, page, 0o644); err != nil {
			log.Fatalf("write preview file %q: %v", *outPath, err)
		}
		fmt.Printf("Wrote Ducks email preview to %s\n", *outPath)
		return
	}

	addr := fmt.Sprintf("127.0.0.1:%d", *port)
	mux := http.NewServeMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write(page)
	})
	fmt.Printf("Email preview ready at http://%s\n", addr)
	log.Fatal(http.ListenAndServe(addr, mux))
}
