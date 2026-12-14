LUNA & ANDGEL — V3 COUPLE SPACE
================================

SOLUTION SIMPLE : RELAIS PRIVE TAILSCALE SUR UN PC WINDOWS
----------------------------------------------------------
1) Installe Node.js 22 ou plus recent et Tailscale sur le PC, puis connecte-le
   au meme tailnet que les telephones.
2) Dans ce dossier, double-clique sur Lancer-Relais.cmd. Le script installe
   les dependances si necessaire, lie le relais a localhost:3001 et configure
   Tailscale Serve HTTPS sur le port 10444 sans remplacer une route existante.
3) Garde la fenetre ouverte. Saisis l'adresse HTTPS affichee (par exemple
   https://nom-de-machine.tailnet.ts.net:10444) dans les deux applications.
   L'APK utilise cette adresse par defaut.
4) Dans chaque application, choisis le profil correspondant (Andgel ou Luna).
   Aucun code partage n'est demande; l'acces au relais repose sur les ACL du
   tailnet Tailscale.
5) Le PC, le relais et Tailscale doivent rester actifs. Les messages en attente
   restent sur le PC. Arrete le relais avec Ctrl+C dans la fenetre.

Le relais et les messages en attente sont heberges sur le PC. Tailscale Serve
fournit une adresse HTTPS/WSS accessible uniquement aux appareils autorises du
tailnet; aucun port public ni compte Cloudflare/Vercel/Redis n'est requis.
La selection du profil n'est pas une authentification individuelle: les
appareils autorises par les ACL Tailscale peuvent se presenter comme Luna ou
Andgel. Les messages restent chiffres de bout en bout par des cles locales a
chaque application. Si AryxPortal gere deja Luna, lance-la depuis la carte Luna
au lieu de demarrer une seconde instance avec ce script.

FONCTIONS ET LIMITES
- Les messages texte, photos, vocaux, réactions, réponses, accusés, dates,
  notes, tâches, albums et jeux sont synchronisés par des enveloppes chiffrées.
- Les photos d'albums sont compressées; l'espace des albums est limité à
  environ 2,5 Mo afin de rester compatible avec le stockage des téléphones.
- La position est facultative, approximative et partagée uniquement après
  autorisation explicite; le suivi s'arrête avec le bouton de désactivation.
- Les vocaux sont enregistrés, prévisualisables, annulables et envoyés après
  confirmation; la durée maximale est de 30 secondes.
- Le relais PC doit rester allume pour la livraison hors ligne. Les messages
  restent en attente sur le PC pendant l'absence de l'autre telephone.

NOTIFICATIONS EN ARRIERE-PLAN (CONFIGURATION REQUISE)
------------------------------------------------------
Les notifications poussees utilisent Firebase Cloud Messaging (FCM); elles
ne fonctionnent pas sans la configuration Firebase:
1) Dans Firebase Console, cree un projet et ajoute une application Android dont
   l'identifiant est `com.lunaandgel.privatechat`.
2) Telecharge `google-services.json` et place-le dans `android\app\`.
3) Dans Firebase > Parametres du projet > Comptes de service, genere une cle
   privee Admin SDK. Place le JSON sur le PC sous
   `%LOCALAPPDATA%\LunaAndgel\firebase-service-account.json`. Ne le partage pas
   et ne le committe jamais.
4) Reconstruis l'APK avec `npm run android:apk`, redemarre `Lancer-Relais.cmd`,
   puis active les notifications dans Options > Notifications sur les deux
   telephones.
Pour que les APK publiees par GitHub incluent FCM, ajoute aussi le secret
`GOOGLE_SERVICES_JSON_BASE64` au depot, avec le contenu Base64 de
`android\app\google-services.json`. Le compte Admin SDK reste uniquement sur
le PC du relais.
Le relais envoie uniquement un texte generique, une categorie et un identifiant
de canal Android; le contenu des messages ne quitte pas le chiffrement de bout
en bout. Les coeurs et calins utilisent un canal de notification avec vibration
dediee. L'ecran Options > Notifications affiche l'etat reel du relais et du
telephone.
Sans FCM, les alertes locales fonctionnent seulement si l'application est
autorisee a notifier et si elle recoit encore les messages du relais. Android
peut suspendre cette connexion; aucune notification ne peut reveiller
l'application fermee sans la configuration Firebase ci-dessus.


The PC method does not use Vercel or Redis. Persistent relay data is kept under
`%LOCALAPPDATA%\LunaAndgel\data`; do not delete that folder if you want to keep
pending messages, scheduled messages, and public keys.


BUILD ANDROID APK
-----------------
Run `npm install` and then `npm run android:apk` on a machine with Java and the
Android SDK installed. The installable debug APK is written to
`Luna-Andgel.apk` in the project root. Install this same file on both phones;
each phone keeps its selected profile and local encryption keys. It is a debug
build for direct installation, not a Play Store release. This source currently
builds version 1.0.14 (code 1014). For a later local build, set
`$env:LUNA_VERSION_CODE` and `$env:LUNA_VERSION_NAME` to values greater than the
installed build before running the command. GitHub releases use a separate
increasing versionCode sequence and the 1.1.x version line.

IMPORTANT
---------
- Une premiere connexion a deux est necessaire pour echanger les cles ECDH.
- Ne supprime pas `%LOCALAPPDATA%\LunaAndgel\data`: cette donnee contient les
  messages en attente, les cles publiques et les appareils FCM enregistres.
- L'application doit rester ouverte pour le partage de position et le suivi
  des changements; Android peut suspendre le processus en arriere-plan.
- L'acces distant depend de la connexion Tailscale et des ACL du tailnet.

DEPOT GITHUB ET MISES A JOUR APK
--------------------------------
Le depot et ses releases doivent etre publics pour que l'application puisse
verifier les mises a jour sans stocker de jeton GitHub dans le telephone.
Les cles Firebase et le fichier de signature ne sont pas publies dans le depot.

Depuis PowerShell, dans le dossier du projet:
  cd "$env:USERPROFILE\Desktop\Projet\luna-andgel"
  winget install --id GitHub.cli -e
  gh auth login
  git init -b main
  git add .
  git commit -m "Initial Luna and Andgel app"
  gh repo create luna-andgel --public --source=. --remote=origin

L'APK deja installee a ete signee avec le keystore Android local. Pour permettre
une mise a jour sans desinstaller l'application ni perdre les donnees locales,
le workflow reutilise ce meme keystore. Dans le meme PowerShell:
  $repo = gh repo view --json nameWithOwner -q .nameWithOwner
  $key = Join-Path $env:USERPROFILE '.android\debug.keystore'
  $base64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($key))
  gh secret set ANDROID_KEYSTORE_BASE64 --repo $repo --body $base64
  gh secret set ANDROID_KEYSTORE_PASSWORD --repo $repo --body android
  gh secret set ANDROID_KEY_ALIAS --repo $repo --body androiddebugkey
  gh secret set ANDROID_KEY_PASSWORD --repo $repo --body android

Si Firebase est configure, ajoute egalement sa configuration de build:
  $firebase = Join-Path (Get-Location) 'android\app\google-services.json'
  $firebase64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($firebase))
  gh secret set GOOGLE_SERVICES_JSON_BASE64 --repo $repo --body $firebase64

Puis pousse le commit (le premier build demarre avec tous les secrets en place):
  git push -u origin main

Ne publie jamais le fichier debug.keystore. Le workflow GitHub Actions cree une
release signee a chaque push sur main. Apres le premier build vert dans l'onglet
Actions, telecharge une fois Luna-Andgel.apk depuis Releases et installe-la
par-dessus l'ancienne application. La signature identique conserve ses donnees.
Garde une copie privee et sauvegardee du keystore; sans cette cle, aucune mise a
jour ne pourra remplacer l'application installee.
Ensuite, l'application verifie les releases et telecharge la nouvelle APK au
demarrage; le bouton "Installer la mise a jour" ouvre l'installateur Android.
Android demandera une confirmation et, la premiere
fois, l'autorisation "Installer des applications inconnues" pour Luna & Andgel;
l'installation ne peut pas etre faite silencieusement.

Pour publier les changements suivants:
  git add .
  git commit -m "Update Luna and Andgel"
  git push

Le workflow attribue un nouveau code de version, construit et signe l'APK, puis
publie la release. N'utilise pas une autre cle de signature; Android refuserait
les mises a jour par-dessus l'application installee.
