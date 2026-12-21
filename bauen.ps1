# Nach jeder Änderung in public/*.mjs ausführen: packt alles in eine Datei.
# Antigravity lädt im Seitenfenster nur normale Skripte, keine Module.
Set-Location "$PSScriptRoot\sidecars\hail-mary\public"
npx --yes esbuild app.mjs --bundle --minify --format=iife --target=es2022 --charset=utf8 --legal-comments=inline --outfile=hail-mary.js
