# Gira dentro l'immagine connectiq-tester: compila quadrante e campo dati, li prova e fotografa l'orologio simulato
cd /app/garmin; mkdir -p out; exec > out/registro.txt 2>&1
apt-get -qq update >/dev/null; apt-get -qq -y install imagemagick python3 xdotool tesseract-ocr >/dev/null
openssl genrsa -out /tmp/k.pem 4096 2>/dev/null; openssl pkcs8 -topk8 -inform PEM -outform DER -in /tmp/k.pem -out /tmp/k.der -nocrypt
for d in fenix7pro fenix7spro fenix7xpro; do
  monkeyc -f monkey.jungle -d $d -o out/GlucoAI_$d.prg -y /tmp/k.der -r && echo "OK $d"
  monkeyc -f campo/monkey.jungle -d $d -o out/GlucoAI_campo_$d.prg -y /tmp/k.der -r && echo "OK campo $d"
done
monkeyc -e -r -f monkey.jungle -o out/GlucoAI_store.iq -y /tmp/k.der && echo "OK pacchetto store"
monkeyc -e -r -f campo/monkey.jungle -o out/GlucoAI_campo_store.iq -y /tmp/k.der && echo "OK pacchetto store del campo"

# Da qui in poi solo prove: le letture sono inventate, nelle foto non finiscono mai quelle vere
sed -i 's#"https://[^"]*sgv.json"#"http://127.0.0.1:17580/night.json"#' source/GlucoSfondo.mc campo/source/CampoLettura.mc
python3 prova/xdrip_finto.py & sleep 1
export DISPLAY=:1; Xvfb :1 -screen 0 1280x1024x24 >/dev/null 2>&1 & sleep 2; export DISPLAY=:1
simulator >/dev/null 2>&1 & sleep 8
scatta() { import -window root /tmp/s.png; convert /tmp/s.png -crop 460x470+0+0 +repage out/$1.png; }
prove() { monkeyc -f $1 -d fenix7pro -o /tmp/test.prg -y /tmp/k.der -t; timeout 60 monkeydo /tmp/test.prg fenix7pro -t; }
# foto <cartella finti> <jungle> <nome> <mg> <direzione> <minuti> <pagina>
foto() {
  F=$1/Fonte.mc; cp $F /tmp/Fonte.mc; sed -i "s/MG = 128/MG = $4/; s/\"Flat\"/\"$5\"/; s/RIT = 1;/RIT = $6;/; s/PAG = 4;/PAG = ${7:-4};/" $F
  monkeyc -l 0 -f $2 -d fenix7pro -o /tmp/$3.prg -y /tmp/k.der; cp /tmp/Fonte.mc $F
  timeout 14 monkeydo /tmp/$3.prg fenix7pro & sleep 11; scatta $3; sleep 5
}
# Il simulatore rifiuta http anche verso il telefono; Garmin Connect su Android invece accetta 127.0.0.1. Si toglie la spunta nel suo menu
permetti_http() {
  monkeyc -f campo/monkey.jungle -d fenix7pro -o /tmp/campo.prg -y /tmp/k.der; timeout 25 monkeydo /tmp/campo.prg fenix7pro & sleep 12
  xdotool mousemove 73 12 click 1; sleep 2; import -window root -resize 300% /tmp/menu.png
  XY=$(tesseract /tmp/menu.png - --psm 11 tsv 2>/dev/null | awk -F'\t' '$12 ~ /HTTPS/ {print int(($7+$9/2)/3), int(($8+$10/2)/3); exit}'); echo "voce HTTPS: $XY"
  [ -n "$XY" ] && xdotool mousemove $XY click 1; sleep 15
}
campo() {
  echo '--- campo dati'; prove campo/monkey.jungle
  f() { foto campo/finti campo/finto.jungle "$@"; }
  f campo_normale 128 FortyFiveUp 1 4; f campo_basso 62 DoubleDown 0 4; f campo_alto 263 Flat 2 7; f campo_vecchio 110 Flat 14 7; f campo_vecchio4 110 Flat 14 4; f campo_perso 110 Flat 40 4
  [ -n "$SOLO_FOTO" ] && return
  echo '--- campo dati, 4 minuti: negli ultimi due xDrip non risponde'
  timeout 245 monkeydo /tmp/campo.prg fenix7pro & sleep 80; scatta campo_vero; sleep 35; touch /tmp/guasto; sleep 125; scatta campo_riserva; rm /tmp/guasto; sleep 8
}
quadrante() {
  echo '--- quadrante'; prove monkey.jungle
  f() { foto prova/finti finto.jungle "$@"; }
  f normale 128 Flat 1; f bassa 62 SingleDown 2; f alta 263 DoubleUp 0; f vecchia 110 Flat 14; f persa 110 Flat 40
  echo '--- spinta dal telefono'; monkeyc -f prova/editore/monkey.jungle -d fenix7pro -o /tmp/editore.prg -y /tmp/k.der; monkeyc -f monkey.jungle -d fenix7pro -o /tmp/vero.prg -y /tmp/k.der
  timeout 12 monkeydo /tmp/editore.prg fenix7pro; sleep 2
  timeout 45 monkeydo /tmp/vero.prg fenix7pro & sleep 15; scatta spinta; sleep 26; scatta vero; sleep 6
}
SOLO_FOTO=1; permetti_http; campo
rm -rf out/gen out/mir out/*-mir out/*.debug.xml out/*.json; ls -la out
