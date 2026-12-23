# Gira dentro l'immagine connectiq-tester: compila il quadrante, prova e fotografa l'orologio simulato
cd /app/garmin; mkdir -p out; exec > out/registro.txt 2>&1
apt-get -qq update >/dev/null; apt-get -qq -y install imagemagick python3 xdotool tesseract-ocr >/dev/null
openssl genrsa -out /tmp/k.pem 4096 2>/dev/null; openssl pkcs8 -topk8 -inform PEM -outform DER -in /tmp/k.pem -out /tmp/k.der -nocrypt
for d in fenix7pro fenix7spro fenix7xpro; do monkeyc -f monkey.jungle -d $d -o out/GlucoAI_$d.prg -y /tmp/k.der -r && echo "OK $d"; done
monkeyc -e -r -f monkey.jungle -o out/GlucoAI_store.iq -y /tmp/k.der && echo "OK pacchetto store"
for d in fenix7pro fenix7spro fenix7xpro; do monkeyc -f campo/monkey.jungle -d $d -o out/GlucoAI_campo_$d.prg -y /tmp/k.der -r && echo "OK campo $d"; done
monkeyc -e -r -f campo/monkey.jungle -o out/GlucoAI_campo_store.iq -y /tmp/k.der && echo "OK pacchetto store del campo"
python3 prova/xdrip_finto.py & # niente dati veri nelle prove
export DISPLAY=:1; Xvfb :1 -screen 0 1280x1024x24 >/dev/null 2>&1 & sleep 2; export DISPLAY=:1
simulator >/dev/null 2>&1 & sleep 8
echo '--- prove'; monkeyc -f monkey.jungle -d fenix7pro -o /tmp/test.prg -y /tmp/k.der -t; timeout 60 monkeydo /tmp/test.prg fenix7pro -t
scatta() { import -window root /tmp/s.png; convert /tmp/s.png -crop 460x470+0+0 +repage out/$1.png; }
F=prova/finti/Fonte.mc; cp $F /tmp/Fonte.mc
foto() { sed "s/MG = 128/MG = $2/; s/\"Flat\"/\"$3\"/; s/RIT = 1;/RIT = $4;/" /tmp/Fonte.mc > $F; monkeyc -f finto.jungle -d fenix7pro -o /tmp/$1.prg -y /tmp/k.der; timeout 14 monkeydo /tmp/$1.prg fenix7pro & sleep 11; scatta $1; sleep 5; }
foto normale 128 Flat 1; foto bassa 62 SingleDown 2; foto alta 263 DoubleUp 0; foto vecchia 110 Flat 14; foto persa 110 Flat 40
cp /tmp/Fonte.mc $F
echo '--- spinta dal telefono'; monkeyc -f prova/editore/monkey.jungle -d fenix7pro -o /tmp/editore.prg -y /tmp/k.der; monkeyc -f monkey.jungle -d fenix7pro -o /tmp/vero.prg -y /tmp/k.der
timeout 12 monkeydo /tmp/editore.prg fenix7pro; sleep 2
timeout 45 monkeydo /tmp/vero.prg fenix7pro & sleep 15; scatta spinta; sleep 26; scatta vero; sleep 6
echo '--- campo dati'; monkeyc -f campo/monkey.jungle -d fenix7pro -o /tmp/ctest.prg -y /tmp/k.der -t; timeout 60 monkeydo /tmp/ctest.prg fenix7pro -t
F=campo/finti/Fonte.mc; cp $F /tmp/Fonte.mc
foto() { sed "s/MG = 128/MG = $2/; s/\"Flat\"/\"$3\"/; s/RIT = 1;/RIT = $4;/; s/PAG = 4;/PAG = $5;/" /tmp/Fonte.mc > $F; monkeyc -f campo/finto.jungle -d fenix7pro -o /tmp/$1.prg -y /tmp/k.der; timeout 14 monkeydo /tmp/$1.prg fenix7pro & sleep 11; scatta $1; sleep 5; }
foto campo_normale 128 FortyFiveUp 1 4; foto campo_basso 62 DoubleDown 0 4; foto campo_alto 263 Flat 2 7; foto campo_vecchio 110 Flat 14 7; foto campo_vecchio4 110 Flat 14 4; foto campo_perso 110 Flat 40 4
cp /tmp/Fonte.mc $F
echo '--- campo dati con xDrip finto, 5 minuti'; monkeyc -f campo/monkey.jungle -d fenix7pro -o /tmp/campo.prg -y /tmp/k.der
timeout 330 monkeydo /tmp/campo.prg fenix7pro & sleep 100; scatta campo_vero; sleep 215; scatta campo_vero5; sleep 20
rm -rf out/gen out/*-mir out/*.debug.xml out/*-settings.json; ls -la out
