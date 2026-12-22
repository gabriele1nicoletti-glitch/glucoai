#!/bin/bash
# Gira dentro l'immagine connectiq-tester: compila per i Fenix 7 Pro, prova e fotografa l'orologio simulato
cd /app/garmin; mkdir -p out; exec > out/registro.txt 2>&1
apt-get -qq update >/dev/null; apt-get -qq -y install imagemagick python3 xdotool tesseract-ocr >/dev/null
D=/root/.Garmin/ConnectIQ/Devices; MOD=$(ls $D | grep -E '^fenix7.*pro$'); echo "modelli:" $MOD
for d in $MOD; do grep -q "\"$d\"" manifest.xml || sed -i "s#</iq:products>#<iq:product id=\"$d\"/></iq:products>#" manifest.xml; done
openssl genrsa -out /tmp/k.pem 4096 2>/dev/null; openssl pkcs8 -topk8 -inform PEM -outform DER -in /tmp/k.pem -out /tmp/k.der -nocrypt
for d in $MOD; do monkeyc -f monkey.jungle -d $d -o out/GlucoAI_$d.prg -y /tmp/k.der -r -w && echo "OK $d"; done
export DISPLAY=:1; Xvfb :1 -screen 0 1280x1024x24 >/dev/null 2>&1 & sleep 2; export DISPLAY=:1
simulator >/dev/null 2>&1 & sleep 8
echo '--- prove'; monkeyc -f monkey.jungle -d fenix7pro -o /tmp/test.prg -y /tmp/k.der -t; timeout 60 monkeydo /tmp/test.prg fenix7pro -t
foto() { python3 prova/xdrip_finto.py $3 $4 $5 & P=$!; sleep 1; timeout 40 monkeydo /tmp/$2.prg $2 & sleep 22; import -window root out/$1.png; kill $P; sleep 22; }
for d in fenix7pro; do monkeyc -f monkey.jungle -d $d -o /tmp/$d.prg -y /tmp/k.der; done
# Il simulatore rifiuta http anche verso il telefono; Garmin Connect su Android invece accetta 127.0.0.1. Si toglie la spunta nel suo menu
monkeydo /tmp/fenix7pro.prg fenix7pro & sleep 12; xdotool mousemove 73 12 click 1; sleep 2; import -window root /tmp/menu.png; cp /tmp/menu.png out/menu.png
convert /tmp/menu.png -resize 300% /tmp/menu3.png
XY=$(tesseract /tmp/menu3.png - --psm 11 tsv 2>/dev/null | awk -F'\t' '$12 ~ /HTTPS/ {print int(($7+$9/2)/3), int(($8+$10/2)/3); exit}'); echo "voce HTTPS: $XY"
[ -n "$XY" ] && xdotool mousemove $XY click 1; sleep 3
foto normale fenix7pro 128 Flat 0.4; foto bassa fenix7pro 66 SingleDown 1; foto alta fenix7pro 213 DoubleUp 0.2; foto vecchia fenix7pro 110 Flat 14
rm -rf out/gen out/*-mir out/*.debug.xml out/*-settings.json; ls -la out
