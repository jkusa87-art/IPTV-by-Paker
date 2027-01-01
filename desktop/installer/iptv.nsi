; Instalator „IPTV by Paker” – NSIS 3, kodowanie UTF-8 z BOM
; Plik generowany: tools/gen-nsi.py z tools/iptv.nsi.in
Unicode true
ManifestDPIAware true
!define APPNAME "IPTV by Paker"
!define EXE "IPTV by Paker.exe"
!ifndef VERSION
  !define VERSION "2.16.0"
!endif
!ifndef SRCDIR
  !define SRCDIR "..\dist\win-unpacked"
!endif
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\PakerIPTV"

!ifdef LEGACY ; 32 bity, Windows 7 i nowsze
OutFile "IPTV-Windows7.exe"
InstallDir "$PROGRAMFILES32\IPTV by Paker"
!else
OutFile "IPTV-Setup-${VERSION}.exe"
InstallDir "$PROGRAMFILES64\IPTV by Paker"
!endif
InstallDirRegKey HKLM "${UNINSTKEY}" "InstallLocation"
RequestExecutionLevel admin
SetCompressor /SOLID lzma
SetCompressorDictSize 64
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${APPNAME}"
VIAddVersionKey "FileDescription" "Instalator ${APPNAME}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Copyright © 2026 PakerSoft (pakersoft.com) – licencja GPL v3"
VIAddVersionKey "CompanyName" "Paker"

!include "MUI2.nsh"
!include "x64.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"
!ifdef LEGACY
  !include "WinVer.nsh"
!endif
!include "nsDialogs.nsh"
!include "skroty.nsh"

!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "welcome.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "welcome.bmp"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_RIGHT
!define MUI_HEADERIMAGE_BITMAP "header.bmp"
!define MUI_ABORTWARNING
!define MUI_LANGDLL_REGISTRY_ROOT "HKLM"
!define MUI_LANGDLL_REGISTRY_KEY "Software\Paker\IPTV"
!define MUI_LANGDLL_REGISTRY_VALUENAME "InstallerLanguage"

!define MUI_WELCOMEPAGE_TITLE "$(T_WELCOME)"
!ifdef LEGACY
  !define MUI_WELCOMEPAGE_TEXT "$(T_WELCOME_TEXT)$\r$\n$\r$\n$(T_WIN7)"
!else
  !define MUI_WELCOMEPAGE_TEXT "$(T_WELCOME_TEXT)"
!endif
!define MUI_PAGE_CUSTOMFUNCTION_SHOW WelcomeAnimShow
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE WelcomeAnimLeave
!insertmacro MUI_PAGE_WELCOME
Page custom LangPageShow LangPageLeave

; ───── animowany ekran powitalny (4 klatki, kolejność tam i z powrotem) ─────
Var AnimIdx
Var AnimImg
Function WelcomeAnimShow
  InitPluginsDir
  File "/oname=$PLUGINSDIR\wa1.bmp" "welcome-1.bmp"
  File "/oname=$PLUGINSDIR\wa2.bmp" "welcome-2.bmp"
  File "/oname=$PLUGINSDIR\wa3.bmp" "welcome-3.bmp"
  File "/oname=$PLUGINSDIR\wa4.bmp" "welcome-4.bmp"
  StrCpy $AnimIdx 0
  StrCpy $AnimImg ""
  ${NSD_CreateTimer} WelcomeAnimTick 250
FunctionEnd
Function WelcomeAnimTick
  Push $0
  IntOp $AnimIdx $AnimIdx + 1
  ${If} $AnimIdx >= 6
    StrCpy $AnimIdx 0
  ${EndIf}
  ${If} $AnimIdx > 3
    IntOp $0 7 - $AnimIdx
  ${Else}
    IntOp $0 $AnimIdx + 1
  ${EndIf}
  ${If} $AnimImg != ""
    ${NSD_FreeImage} $AnimImg
  ${EndIf}
  ${NSD_SetStretchedImage} $mui.WelcomePage.Image "$PLUGINSDIR\wa$0.bmp" $AnimImg
  Pop $0
FunctionEnd
Function WelcomeAnimLeave
  ${NSD_KillTimer} WelcomeAnimTick
FunctionEnd

!insertmacro MUI_PAGE_LICENSE "license.txt"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES

!define MUI_FINISHPAGE_TITLE "$(T_FINISH)"
!define MUI_FINISHPAGE_TEXT "$(T_FINISH_TEXT)"
!define MUI_FINISHPAGE_RUN ""
!define MUI_FINISHPAGE_RUN_TEXT "$(T_RUN)"
!define MUI_FINISHPAGE_RUN_FUNCTION RunAsUser
!define MUI_PAGE_CUSTOMFUNCTION_SHOW FinishImgShow
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!define LP_FULL
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Polish"
!insertmacro MUI_LANGUAGE "German"
!insertmacro MUI_LANGUAGE "French"
!insertmacro MUI_LANGUAGE "Spanish"
!insertmacro MUI_LANGUAGE "Italian"
!insertmacro MUI_LANGUAGE "PortugueseBR"
!insertmacro MUI_LANGUAGE "Dutch"
!insertmacro MUI_LANGUAGE "Czech"
!insertmacro MUI_LANGUAGE "Slovak"
!insertmacro MUI_LANGUAGE "Ukrainian"
!insertmacro MUI_LANGUAGE "Russian"
!insertmacro MUI_LANGUAGE "Turkish"
!insertmacro MUI_LANGUAGE "SimpChinese"
!include "langpage.nsh"
!ifdef LEGACY
  !include "win7.nsh"
!endif
!insertmacro MUI_RESERVEFILE_LANGDLL

Name "$(APPTITLE)"
BrandingText "$(APPTITLE) ${VERSION}"
LangString T_WELCOME_TEXT ${LANG_ENGLISH} "Free internet TV player from the Paker family – no account needed.$\r$\n$\r$\nAdd the M3U playlist or Xtream Codes details from your provider and watch channels with a TV guide, catch-up and favourites. The program itself contains no channels.$\r$\n$\r$\nClick Next to continue."
LangString T_WELCOME_TEXT ${LANG_POLISH} "Darmowy odtwarzacz telewizji internetowej z rodziny programów Paker – bez konta.$\r$\n$\r$\nDodaj listę M3U albo dane Xtream Codes od swojego dostawcy i oglądaj kanały z przewodnikiem TV, archiwum i ulubionymi. Sam program nie zawiera żadnych kanałów.$\r$\n$\r$\nKliknij Dalej, aby kontynuować."
LangString T_WELCOME_TEXT ${LANG_GERMAN} "Kostenloser Internet-TV-Player aus der Paker-Familie – ohne Konto.$\r$\n$\r$\nFügen Sie die M3U-Liste oder Xtream-Codes-Daten Ihres Anbieters hinzu und sehen Sie Sender mit TV-Guide, Catch-up und Favoriten. Das Programm selbst enthält keine Sender.$\r$\n$\r$\nKlicken Sie auf Weiter."
LangString T_WELCOME_TEXT ${LANG_FRENCH} "Lecteur de TV par Internet gratuit de la famille Paker – sans compte.$\r$\n$\r$\nAjoutez la liste M3U ou les identifiants Xtream Codes de votre fournisseur et regardez les chaînes avec guide TV, replay et favoris. Le programme ne contient aucune chaîne.$\r$\n$\r$\nCliquez sur Suivant pour continuer."
LangString T_WELCOME_TEXT ${LANG_SPANISH} "Reproductor gratuito de TV por Internet de la familia Paker, sin cuenta.$\r$\n$\r$\nAñade la lista M3U o los datos Xtream Codes de tu proveedor y mira los canales con guía de TV, catch-up y favoritos. El programa no incluye ningún canal.$\r$\n$\r$\nHaz clic en Siguiente para continuar."
LangString T_WELCOME_TEXT ${LANG_ITALIAN} "Lettore gratuito di TV via Internet della famiglia Paker, senza account.$\r$\n$\r$\nAggiungi la lista M3U o i dati Xtream Codes del tuo fornitore e guarda i canali con guida TV, catch-up e preferiti. Il programma non contiene canali.$\r$\n$\r$\nFai clic su Avanti per continuare."
LangString T_WELCOME_TEXT ${LANG_PORTUGUESEBR} "Player gratuito de TV pela Internet da família Paker – sem conta.$\r$\n$\r$\nAdicione a lista M3U ou os dados Xtream Codes do seu provedor e assista aos canais com guia de TV, catch-up e favoritos. O programa não contém canais.$\r$\n$\r$\nClique em Avançar para continuar."
LangString T_WELCOME_TEXT ${LANG_DUTCH} "Gratis speler voor internet-tv uit de Paker-familie – zonder account.$\r$\n$\r$\nVoeg de M3U-lijst of Xtream Codes-gegevens van uw aanbieder toe en kijk zenders met tv-gids, terugkijken en favorieten. Het programma bevat zelf geen zenders.$\r$\n$\r$\nKlik op Volgende om door te gaan."
LangString T_WELCOME_TEXT ${LANG_CZECH} "Bezplatný přehrávač internetové televize z rodiny Paker – bez účtu.$\r$\n$\r$\nPřidejte seznam M3U nebo údaje Xtream Codes od svého poskytovatele a sledujte kanály s TV průvodcem, archivem a oblíbenými. Program sám neobsahuje žádné kanály.$\r$\n$\r$\nPokračujte kliknutím na Další."
LangString T_WELCOME_TEXT ${LANG_SLOVAK} "Bezplatný prehrávač internetovej televízie z rodiny Paker – bez účtu.$\r$\n$\r$\nPridajte zoznam M3U alebo údaje Xtream Codes od svojho poskytovateľa a sledujte kanály s TV sprievodcom, archívom a obľúbenými. Program sám neobsahuje žiadne kanály.$\r$\n$\r$\nPokračujte kliknutím na Ďalej."
LangString T_WELCOME_TEXT ${LANG_UKRAINIAN} "Безкоштовний програвач інтернет-телебачення від родини Paker – без облікового запису.$\r$\n$\r$\nДодайте список M3U або дані Xtream Codes від свого провайдера й дивіться канали з телепрограмою, архівом і обраним. Сама програма не містить жодних каналів.$\r$\n$\r$\nНатисніть «Далі», щоб продовжити."
LangString T_WELCOME_TEXT ${LANG_RUSSIAN} "Бесплатный плеер интернет-телевидения от семейства Paker – без учётной записи.$\r$\n$\r$\nДобавьте список M3U или данные Xtream Codes от своего провайдера и смотрите каналы с телепрограммой, архивом и избранным. Сама программа не содержит каналов.$\r$\n$\r$\nНажмите «Далее», чтобы продолжить."
LangString T_WELCOME_TEXT ${LANG_TURKISH} "Paker ailesinden ücretsiz internet TV oynatıcısı – hesap gerekmez.$\r$\n$\r$\nSağlayıcınızın M3U listesini veya Xtream Codes bilgilerini ekleyin, kanalları TV rehberi, geçmiş yayın ve favorilerle izleyin. Programın kendisi hiçbir kanal içermez.$\r$\n$\r$\nDevam etmek için İleri’ye tıklayın."
LangString T_WELCOME_TEXT ${LANG_SIMPCHINESE} "来自 Paker 系列的免费网络电视播放器,无需账户。$\r$\n$\r$\n添加服务商提供的 M3U 列表或 Xtream Codes 信息,即可观看带电视指南、回看和收藏的频道。程序本身不包含任何频道。$\r$\n$\r$\n单击“下一步”继续。"
LangString T_FINISH ${LANG_ENGLISH} "Done"
LangString T_FINISH ${LANG_POLISH} "Gotowe"
LangString T_FINISH ${LANG_GERMAN} "Fertig"
LangString T_FINISH ${LANG_FRENCH} "Terminé"
LangString T_FINISH ${LANG_SPANISH} "Listo"
LangString T_FINISH ${LANG_ITALIAN} "Fatto"
LangString T_FINISH ${LANG_PORTUGUESEBR} "Pronto"
LangString T_FINISH ${LANG_DUTCH} "Klaar"
LangString T_FINISH ${LANG_CZECH} "Hotovo"
LangString T_FINISH ${LANG_SLOVAK} "Hotovo"
LangString T_FINISH ${LANG_UKRAINIAN} "Готово"
LangString T_FINISH ${LANG_RUSSIAN} "Готово"
LangString T_FINISH ${LANG_TURKISH} "Tamam"
LangString T_FINISH ${LANG_SIMPCHINESE} "完成"
LangString T_FINISH_TEXT ${LANG_ENGLISH} "IPTV by Paker is installed.$\r$\n$\r$\nStart the program and add your channel list in Settings → Channel lists."
LangString T_FINISH_TEXT ${LANG_POLISH} "IPTV by Paker jest zainstalowany.$\r$\n$\r$\nUruchom program i dodaj swoją listę kanałów w Ustawienia → Listy kanałów."
LangString T_FINISH_TEXT ${LANG_GERMAN} "IPTV by Paker ist installiert.$\r$\n$\r$\nStarten Sie das Programm und fügen Sie Ihre Senderliste unter Einstellungen → Senderlisten hinzu."
LangString T_FINISH_TEXT ${LANG_FRENCH} "IPTV by Paker est installé.$\r$\n$\r$\nLancez le programme et ajoutez votre liste de chaînes dans Paramètres → Listes de chaînes."
LangString T_FINISH_TEXT ${LANG_SPANISH} "IPTV by Paker está instalado.$\r$\n$\r$\nInicia el programa y añade tu lista de canales en Ajustes → Listas de canales."
LangString T_FINISH_TEXT ${LANG_ITALIAN} "IPTV by Paker è installato.$\r$\n$\r$\nAvvia il programma e aggiungi la tua lista canali in Impostazioni → Liste canali."
LangString T_FINISH_TEXT ${LANG_PORTUGUESEBR} "IPTV by Paker está instalado.$\r$\n$\r$\nInicie o programa e adicione sua lista de canais em Configurações → Listas de canais."
LangString T_FINISH_TEXT ${LANG_DUTCH} "IPTV by Paker is geïnstalleerd.$\r$\n$\r$\nStart het programma en voeg uw zenderlijst toe via Instellingen → Zenderlijsten."
LangString T_FINISH_TEXT ${LANG_CZECH} "IPTV by Paker je nainstalován.$\r$\n$\r$\nSpusťte program a přidejte seznam kanálů v Nastavení → Seznamy kanálů."
LangString T_FINISH_TEXT ${LANG_SLOVAK} "IPTV by Paker je nainštalovaný.$\r$\n$\r$\nSpustite program a pridajte zoznam kanálov v Nastavenia → Zoznamy kanálov."
LangString T_FINISH_TEXT ${LANG_UKRAINIAN} "IPTV by Paker встановлено.$\r$\n$\r$\nЗапустіть програму й додайте список каналів у Налаштування → Списки каналів."
LangString T_FINISH_TEXT ${LANG_RUSSIAN} "IPTV by Paker установлена.$\r$\n$\r$\nЗапустите программу и добавьте список каналов в Настройки → Списки каналов."
LangString T_FINISH_TEXT ${LANG_TURKISH} "IPTV by Paker yüklendi.$\r$\n$\r$\nProgramı başlatın ve kanal listenizi Ayarlar → Kanal listeleri bölümünden ekleyin."
LangString T_FINISH_TEXT ${LANG_SIMPCHINESE} "IPTV by Paker 已安装。$\r$\n$\r$\n启动程序后,在“设置 → 频道列表”中添加你的频道列表。"
LangString T_RUN ${LANG_ENGLISH} "Run IPTV by Paker"
LangString T_RUN ${LANG_POLISH} "Uruchom IPTV by Paker"
LangString T_RUN ${LANG_GERMAN} "Starten: IPTV by Paker"
LangString T_RUN ${LANG_FRENCH} "Lancer IPTV by Paker"
LangString T_RUN ${LANG_SPANISH} "Ejecutar IPTV by Paker"
LangString T_RUN ${LANG_ITALIAN} "Avvia IPTV by Paker"
LangString T_RUN ${LANG_PORTUGUESEBR} "Executar IPTV by Paker"
LangString T_RUN ${LANG_DUTCH} "Start IPTV by Paker"
LangString T_RUN ${LANG_CZECH} "Spustit IPTV by Paker"
LangString T_RUN ${LANG_SLOVAK} "Spustiť IPTV by Paker"
LangString T_RUN ${LANG_UKRAINIAN} "Запустити IPTV by Paker"
LangString T_RUN ${LANG_RUSSIAN} "Запустить IPTV by Paker"
LangString T_RUN ${LANG_TURKISH} "Çalıştır: IPTV by Paker"
LangString T_RUN ${LANG_SIMPCHINESE} "运行 IPTV by Paker"
LangString M_X64 ${LANG_ENGLISH} "This program requires 64-bit Windows 10 or 11."
LangString M_X64 ${LANG_POLISH} "Ten program wymaga 64-bitowego Windows 10 lub 11."
LangString M_X64 ${LANG_GERMAN} "Dieses Programm benötigt Windows 10 oder 11 (64 Bit)."
LangString M_X64 ${LANG_FRENCH} "Ce programme nécessite Windows 10 ou 11 en 64 bits."
LangString M_X64 ${LANG_SPANISH} "Este programa requiere Windows 10 u 11 de 64 bits."
LangString M_X64 ${LANG_ITALIAN} "Questo programma richiede Windows 10 o 11 a 64 bit."
LangString M_X64 ${LANG_PORTUGUESEBR} "Este programa requer Windows 10 ou 11 de 64 bits."
LangString M_X64 ${LANG_DUTCH} "Dit programma vereist 64-bits Windows 10 of 11."
LangString M_X64 ${LANG_CZECH} "Tento program vyžaduje 64bitový Windows 10 nebo 11."
LangString M_X64 ${LANG_SLOVAK} "Tento program vyžaduje 64-bitový Windows 10 alebo 11."
LangString M_X64 ${LANG_UKRAINIAN} "Для програми потрібна 64-бітна Windows 10 або 11."
LangString M_X64 ${LANG_RUSSIAN} "Для программы нужна 64-разрядная Windows 10 или 11."
LangString M_X64 ${LANG_TURKISH} "Bu program 64 bit Windows 10 veya 11 gerektirir."
LangString M_X64 ${LANG_SIMPCHINESE} "本程序需要 64 位 Windows 10 或 11。"
LangString M_SHORTCUT ${LANG_ENGLISH} "Internet TV with a TV guide"
LangString M_SHORTCUT ${LANG_POLISH} "Telewizja internetowa z przewodnikiem TV"
LangString M_SHORTCUT ${LANG_GERMAN} "Internet-TV mit TV-Guide"
LangString M_SHORTCUT ${LANG_FRENCH} "TV par Internet avec guide TV"
LangString M_SHORTCUT ${LANG_SPANISH} "TV por Internet con guía de TV"
LangString M_SHORTCUT ${LANG_ITALIAN} "TV via Internet con guida TV"
LangString M_SHORTCUT ${LANG_PORTUGUESEBR} "TV pela Internet com guia de TV"
LangString M_SHORTCUT ${LANG_DUTCH} "Internet-tv met tv-gids"
LangString M_SHORTCUT ${LANG_CZECH} "Internetová televize s TV průvodcem"
LangString M_SHORTCUT ${LANG_SLOVAK} "Internetová televízia s TV sprievodcom"
LangString M_SHORTCUT ${LANG_UKRAINIAN} "Інтернет-телебачення з телепрограмою"
LangString M_SHORTCUT ${LANG_RUSSIAN} "Интернет-телевидение с телепрограммой"
LangString M_SHORTCUT ${LANG_TURKISH} "TV rehberli internet televizyonu"
LangString M_SHORTCUT ${LANG_SIMPCHINESE} "带电视指南的网络电视"
LangString APPTITLE ${LANG_ENGLISH} "IPTV by Paker"
LangString T_WELCOME ${LANG_ENGLISH} "IPTV by Paker"
LangString APPTITLE ${LANG_POLISH} "IPTV by Paker"
LangString T_WELCOME ${LANG_POLISH} "IPTV by Paker"
LangString APPTITLE ${LANG_GERMAN} "IPTV by Paker"
LangString T_WELCOME ${LANG_GERMAN} "IPTV by Paker"
LangString APPTITLE ${LANG_FRENCH} "IPTV by Paker"
LangString T_WELCOME ${LANG_FRENCH} "IPTV by Paker"
LangString APPTITLE ${LANG_SPANISH} "IPTV by Paker"
LangString T_WELCOME ${LANG_SPANISH} "IPTV by Paker"
LangString APPTITLE ${LANG_ITALIAN} "IPTV by Paker"
LangString T_WELCOME ${LANG_ITALIAN} "IPTV by Paker"
LangString APPTITLE ${LANG_PORTUGUESEBR} "IPTV by Paker"
LangString T_WELCOME ${LANG_PORTUGUESEBR} "IPTV by Paker"
LangString APPTITLE ${LANG_DUTCH} "IPTV by Paker"
LangString T_WELCOME ${LANG_DUTCH} "IPTV by Paker"
LangString APPTITLE ${LANG_CZECH} "IPTV by Paker"
LangString T_WELCOME ${LANG_CZECH} "IPTV by Paker"
LangString APPTITLE ${LANG_SLOVAK} "IPTV by Paker"
LangString T_WELCOME ${LANG_SLOVAK} "IPTV by Paker"
LangString APPTITLE ${LANG_UKRAINIAN} "IPTV by Paker"
LangString T_WELCOME ${LANG_UKRAINIAN} "IPTV by Paker"
LangString APPTITLE ${LANG_RUSSIAN} "IPTV by Paker"
LangString T_WELCOME ${LANG_RUSSIAN} "IPTV by Paker"
LangString APPTITLE ${LANG_TURKISH} "IPTV by Paker"
LangString T_WELCOME ${LANG_TURKISH} "IPTV by Paker"
LangString APPTITLE ${LANG_SIMPCHINESE} "IPTV by Paker"
LangString T_WELCOME ${LANG_SIMPCHINESE} "IPTV by Paker"

; Uruchomienie programu na koncie użytkownika (bez uprawnień administratora) – przez Eksploratora.
Function RunAsUser
  Exec '"$WINDIR\explorer.exe" "$INSTDIR\${EXE}"'
FunctionEnd

Var FinImg
Function FinishImgShow
  InitPluginsDir
  File "/oname=$PLUGINSDIR\fin.bmp" "welcome.bmp"
  ${NSD_SetStretchedImage} $mui.FinishPage.Image "$PLUGINSDIR\fin.bmp" $FinImg
FunctionEnd

Section "Program" SecMain
  SectionIn RO
  SetShellVarContext all
  nsExec::Exec 'taskkill /im "${EXE}" /f'
  Sleep 400
  ${GetFileName} "$INSTDIR" $0
  ${If} $0 != "IPTV by Paker"
    StrCpy $INSTDIR "$INSTDIR\IPTV by Paker"
  ${EndIf}
!ifdef LEGACY
  !insertmacro PakerInnaKopia "${UNINSTKEY}"
!endif
  SetOutPath "$INSTDIR"
  File /r /x "*.pdb" "${SRCDIR}\*.*"
  File "license.txt"
  WriteUninstaller "$INSTDIR\Odinstaluj.exe"

  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\App Paths\${EXE}" "" "$INSTDIR\${EXE}"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  CreateShortCut "$SMPROGRAMS\$(APPTITLE).lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0 SW_SHOWNORMAL "" "$(M_SHORTCUT)"

  WriteRegStr HKLM "${UNINSTKEY}" "DisplayName" "$(APPTITLE)"
  WriteRegStr HKLM "${UNINSTKEY}" "DisplayIcon" "$INSTDIR\${EXE},0"
  WriteRegStr HKLM "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKLM "${UNINSTKEY}" "Publisher" "pakersoft.com"
  WriteRegStr HKLM "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Odinstaluj.exe"'
  WriteRegStr HKLM "${UNINSTKEY}" "QuietUninstallString" '"$INSTDIR\Odinstaluj.exe" /S'
  WriteRegDWORD HKLM "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKLM "${UNINSTKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKLM "${UNINSTKEY}" "EstimatedSize" "$0"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd

Function .onInstSuccess
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/RUN" $R1
  ${IfNot} ${Errors}
    Exec '"$WINDIR\explorer.exe" "$INSTDIR\${EXE}"'
  ${EndIf}
FunctionEnd

Function .onInit
  Call LangParse
!ifdef LEGACY
  ${IfNot} ${AtLeastWin7}
    MessageBox MB_ICONSTOP "$(M_WIN7)"
    Abort
  ${EndIf}
  ${If} ${RunningX64} ; ten sam wpis co wydanie 64-bitowe, żeby widział go Menedżer
    SetRegView 64
  ${EndIf}
!else
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "$(M_X64)"
    Abort
  ${EndIf}
  SetRegView 64
!endif
FunctionEnd

Function un.onInit
  !insertmacro MUI_UNGETLANGUAGE
  ${If} ${RunningX64}
    SetRegView 64
  ${EndIf}
FunctionEnd

Section "Uninstall"
  SetShellVarContext all
  nsExec::Exec 'taskkill /im "${EXE}" /f'
  Sleep 300
  DeleteRegKey HKLM "Software\Microsoft\Windows\CurrentVersion\App Paths\${EXE}"
  DeleteRegKey HKLM "Software\Paker\IPTV"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "io.github.jkusa87art.iptv"
  !insertmacro PakerUsunSkroty "$INSTDIR\${EXE}" all
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  Delete "$SMPROGRAMS\IPTV by Paker.lnk"
  ${un.GetFileName} "$INSTDIR" $0
  ${If} $0 == "IPTV by Paker"
    RMDir /r "$INSTDIR"
  ${Else}
    Delete "$INSTDIR\${EXE}"
    Delete "$INSTDIR\Odinstaluj.exe"
    RMDir "$INSTDIR"
  ${EndIf}
  DeleteRegKey HKLM "${UNINSTKEY}"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd

