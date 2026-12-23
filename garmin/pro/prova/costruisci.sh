# Gira dentro l'immagine connectiq-tester. "app" compila il campo dati Pro e lo fotografa, "vivo" lo prova con un finto xDrip
cd /app/garmin; mkdir -p out; exec > out/registro_$1.txt 2>&1
apt-get -qq update >/dev/null; apt-get -qq -y install imagemagick python3 xdotool tesseract-ocr >/dev/null
openssl genrsa -out /tmp/k.pem 4096 2>/dev/null; openssl pkcs8 -topk8 -inform PEM -outform DER -in /tmp/k.pem -out /tmp/k.der -nocrypt
Xvfb :1 -screen 0 1280x1024x24 >/dev/null 2>&1 & sleep 2; export DISPLAY=:1
simulator >/dev/null 2>&1 & sleep 8
scatta() { import -window root /tmp/s.png; convert /tmp/s.png -crop 460x470+0+0 +repage out/$1.png; }
# foto <nome> <mg> <pendenza> <direzione> <minuti> <pagina>: letture inventate, qui non finiscono mai quelle vere
foto() {
  F=pro/finti/Fonte.mc; cp $F /tmp/Fonte.mc; sed -i "s/MG = 128/MG = $2/; s/PEND = 0.0/PEND = $3/; s/\"Flat\"/\"$4\"/; s/RIT = 1;/RIT = $5;/; s/PAG = 1;/PAG = $6;/" $F
  monkeyc -f pro/finto.jungle -d fenix7pro -o /tmp/$1.prg -y /tmp/k.der; cp /tmp/Fonte.mc $F
  timeout 14 monkeydo /tmp/$1.prg fenix7pro & sleep 11; scatta $1; sleep 5
}
app() {
  for d in fenix7 fenix7s fenix7x fenix7pro fenix7spro fenix7xpro; do
    monkeyc -f pro/monkey.jungle -d $d -o out/GlucoAI_Pro_$d.prg -y /tmp/k.der -r && echo "OK $d"
  done
  monkeyc -e -r -f pro/monkey.jungle -o out/GlucoAI_Pro_store.iq -y /tmp/k.der && echo "OK pacchetto store"
  monkeyc -f pro/monkey.jungle -d fenix7pro -o /tmp/test.prg -y /tmp/k.der -t; timeout 60 monkeydo /tmp/test.prg fenix7pro -t; sleep 3
  foto intera 124 -1.6 FortyFiveDown 0 1; foto intera_bassa 62 -2.4 SingleDown 1 1; foto intera_bianca 236 3.2 DoubleUp 0 10; foto intera_vecchia 110 0.0 Flat 14 1
  foto mezza 131 0.9 Flat 1 2; foto mezza_bassa 64 -1.5 FortyFiveDown 3 2; foto mezza_persa 110 0.0 Flat 40 2
  foto terzi 92 -1.9 FortyFiveDown 0 3; foto quattro 128 1.4 FortyFiveUp 1 4; foto sette 62 -3.1 DoubleDown 0 7
}
vivo() {
  sed -i 's#"https://[^"]*sgv.json"#"http://127.0.0.1:17580/night.json"#' pro/source/ProLettura.mc
  # Il simulatore rifiuta http anche verso il telefono; Garmin Connect su Android invece accetta 127.0.0.1. Si toglie la spunta nel suo menu
  monkeyc -f pro/monkey.jungle -d fenix7pro -o /tmp/campo.prg -y /tmp/k.der; timeout 25 monkeydo /tmp/campo.prg fenix7pro & sleep 20
  xdotool mousemove 73 12 click 1; sleep 2; import -window root -resize 300% /tmp/menu.png
  XY=$(tesseract /tmp/menu.png - --psm 11 tsv 2>/dev/null | awk -F'\t' '$12 ~ /HTTPS/ {print int(($7+$9/2)/3), int(($8+$10/2)/3); exit}'); echo "voce HTTPS: $XY"
  [ -n "$XY" ] && xdotool mousemove $XY click 1; sleep 30
  echo '--- 9 minuti con gli intervalli veri del sensore: negli ultimi due xDrip non risponde'
  python3 pro/prova/xdrip_finto.py & sleep 1
  timeout 560 monkeydo /tmp/campo.prg fenix7pro & sleep 250; scatta vero; sleep 170; touch /tmp/guasto; sleep 120; scatta riserva; sleep 22
}
$1
rm -rf out/gen out/mir out/*-mir out/*.debug.xml out/*.json; ls -la out
