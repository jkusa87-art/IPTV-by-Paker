#!/usr/bin/env python3
"""Tworzy desktop/installer/iptv.nsi (UTF-8 z BOM, 14 języków, English pierwszy)."""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
N = json.load(open(os.path.join(ROOT, 'i18n', 'names.json'), encoding='utf-8'))
LANGS = [('en','ENGLISH','English'),('pl','POLISH','Polish'),('de','GERMAN','German'),('fr','FRENCH','French'),('es','SPANISH','Spanish'),('it','ITALIAN','Italian'),('pt','PORTUGUESEBR','PortugueseBR'),('nl','DUTCH','Dutch'),('cs','CZECH','Czech'),('sk','SLOVAK','Slovak'),('uk','UKRAINIAN','Ukrainian'),('ru','RUSSIAN','Russian'),('tr','TURKISH','Turkish'),('zh','SIMPCHINESE','SimpChinese')]
T = {
 'T_WELCOME_TEXT': {
  'en':'Free internet TV player from the Paker family – no account needed.$\\r$\\n$\\r$\\nAdd the M3U playlist or Xtream Codes details from your provider and watch channels with a TV guide, catch-up and favourites. The program itself contains no channels.$\\r$\\n$\\r$\\nClick Next to continue.',
  'pl':'Darmowy odtwarzacz telewizji internetowej z rodziny programów Paker – bez konta.$\\r$\\n$\\r$\\nDodaj listę M3U albo dane Xtream Codes od swojego dostawcy i oglądaj kanały z przewodnikiem TV, archiwum i ulubionymi. Sam program nie zawiera żadnych kanałów.$\\r$\\n$\\r$\\nKliknij Dalej, aby kontynuować.',
  'de':'Kostenloser Internet-TV-Player aus der Paker-Familie – ohne Konto.$\\r$\\n$\\r$\\nFügen Sie die M3U-Liste oder Xtream-Codes-Daten Ihres Anbieters hinzu und sehen Sie Sender mit TV-Guide, Catch-up und Favoriten. Das Programm selbst enthält keine Sender.$\\r$\\n$\\r$\\nKlicken Sie auf Weiter.',
  'fr':'Lecteur de TV par Internet gratuit de la famille Paker – sans compte.$\\r$\\n$\\r$\\nAjoutez la liste M3U ou les identifiants Xtream Codes de votre fournisseur et regardez les chaînes avec guide TV, replay et favoris. Le programme ne contient aucune chaîne.$\\r$\\n$\\r$\\nCliquez sur Suivant pour continuer.',
  'es':'Reproductor gratuito de TV por Internet de la familia Paker, sin cuenta.$\\r$\\n$\\r$\\nAñade la lista M3U o los datos Xtream Codes de tu proveedor y mira los canales con guía de TV, catch-up y favoritos. El programa no incluye ningún canal.$\\r$\\n$\\r$\\nHaz clic en Siguiente para continuar.',
  'it':'Lettore gratuito di TV via Internet della famiglia Paker, senza account.$\\r$\\n$\\r$\\nAggiungi la lista M3U o i dati Xtream Codes del tuo fornitore e guarda i canali con guida TV, catch-up e preferiti. Il programma non contiene canali.$\\r$\\n$\\r$\\nFai clic su Avanti per continuare.',
  'pt':'Player gratuito de TV pela Internet da família Paker – sem conta.$\\r$\\n$\\r$\\nAdicione a lista M3U ou os dados Xtream Codes do seu provedor e assista aos canais com guia de TV, catch-up e favoritos. O programa não contém canais.$\\r$\\n$\\r$\\nClique em Avançar para continuar.',
  'nl':'Gratis speler voor internet-tv uit de Paker-familie – zonder account.$\\r$\\n$\\r$\\nVoeg de M3U-lijst of Xtream Codes-gegevens van uw aanbieder toe en kijk zenders met tv-gids, terugkijken en favorieten. Het programma bevat zelf geen zenders.$\\r$\\n$\\r$\\nKlik op Volgende om door te gaan.',
  'cs':'Bezplatný přehrávač internetové televize z rodiny Paker – bez účtu.$\\r$\\n$\\r$\\nPřidejte seznam M3U nebo údaje Xtream Codes od svého poskytovatele a sledujte kanály s TV průvodcem, archivem a oblíbenými. Program sám neobsahuje žádné kanály.$\\r$\\n$\\r$\\nPokračujte kliknutím na Další.',
  'sk':'Bezplatný prehrávač internetovej televízie z rodiny Paker – bez účtu.$\\r$\\n$\\r$\\nPridajte zoznam M3U alebo údaje Xtream Codes od svojho poskytovateľa a sledujte kanály s TV sprievodcom, archívom a obľúbenými. Program sám neobsahuje žiadne kanály.$\\r$\\n$\\r$\\nPokračujte kliknutím na Ďalej.',
  'uk':'Безкоштовний програвач інтернет-телебачення від родини Paker – без облікового запису.$\\r$\\n$\\r$\\nДодайте список M3U або дані Xtream Codes від свого провайдера й дивіться канали з телепрограмою, архівом і обраним. Сама програма не містить жодних каналів.$\\r$\\n$\\r$\\nНатисніть «Далі», щоб продовжити.',
  'ru':'Бесплатный плеер интернет-телевидения от семейства Paker – без учётной записи.$\\r$\\n$\\r$\\nДобавьте список M3U или данные Xtream Codes от своего провайдера и смотрите каналы с телепрограммой, архивом и избранным. Сама программа не содержит каналов.$\\r$\\n$\\r$\\nНажмите «Далее», чтобы продолжить.',
  'tr':'Paker ailesinden ücretsiz internet TV oynatıcısı – hesap gerekmez.$\\r$\\n$\\r$\\nSağlayıcınızın M3U listesini veya Xtream Codes bilgilerini ekleyin, kanalları TV rehberi, geçmiş yayın ve favorilerle izleyin. Programın kendisi hiçbir kanal içermez.$\\r$\\n$\\r$\\nDevam etmek için İleri’ye tıklayın.',
  'zh':'来自 Paker 系列的免费网络电视播放器,无需账户。$\\r$\\n$\\r$\\n添加服务商提供的 M3U 列表或 Xtream Codes 信息,即可观看带电视指南、回看和收藏的频道。程序本身不包含任何频道。$\\r$\\n$\\r$\\n单击“下一步”继续。'},
 'T_FINISH': {'en':'Done','pl':'Gotowe','de':'Fertig','fr':'Terminé','es':'Listo','it':'Fatto','pt':'Pronto','nl':'Klaar','cs':'Hotovo','sk':'Hotovo','uk':'Готово','ru':'Готово','tr':'Tamam','zh':'完成'},
 'T_FINISH_TEXT_X': {
  'en':'is installed.$\\r$\\n$\\r$\\nStart the program and add your channel list in Settings → Channel lists.',
  'pl':'jest zainstalowany.$\\r$\\n$\\r$\\nUruchom program i dodaj swoją listę kanałów w Ustawienia → Listy kanałów.',
  'de':'ist installiert.$\\r$\\n$\\r$\\nStarten Sie das Programm und fügen Sie Ihre Senderliste unter Einstellungen → Senderlisten hinzu.',
  'fr':'est installé.$\\r$\\n$\\r$\\nLancez le programme et ajoutez votre liste de chaînes dans Paramètres → Listes de chaînes.',
  'es':'está instalado.$\\r$\\n$\\r$\\nInicia el programa y añade tu lista de canales en Ajustes → Listas de canales.',
  'it':'è installato.$\\r$\\n$\\r$\\nAvvia il programma e aggiungi la tua lista canali in Impostazioni → Liste canali.',
  'pt':'está instalado.$\\r$\\n$\\r$\\nInicie o programa e adicione sua lista de canais em Configurações → Listas de canais.',
  'nl':'is geïnstalleerd.$\\r$\\n$\\r$\\nStart het programma en voeg uw zenderlijst toe via Instellingen → Zenderlijsten.',
  'cs':'je nainstalován.$\\r$\\n$\\r$\\nSpusťte program a přidejte seznam kanálů v Nastavení → Seznamy kanálů.',
  'sk':'je nainštalovaný.$\\r$\\n$\\r$\\nSpustite program a pridajte zoznam kanálov v Nastavenia → Zoznamy kanálov.',
  'uk':'встановлено.$\\r$\\n$\\r$\\nЗапустіть програму й додайте список каналів у Налаштування → Списки каналів.',
  'ru':'установлена.$\\r$\\n$\\r$\\nЗапустите программу и добавьте список каналов в Настройки → Списки каналов.',
  'tr':'yüklendi.$\\r$\\n$\\r$\\nProgramı başlatın ve kanal listenizi Ayarlar → Kanal listeleri bölümünden ekleyin.',
  'zh':'已安装。$\\r$\\n$\\r$\\n启动程序后,在“设置 → 频道列表”中添加你的频道列表。'},
 'T_RUN_X': {'en':'Run','pl':'Uruchom','de':'Starten:','fr':'Lancer','es':'Ejecutar','it':'Avvia','pt':'Executar','nl':'Start','cs':'Spustit','sk':'Spustiť','uk':'Запустити','ru':'Запустить','tr':'Çalıştır:','zh':'运行'},
 'M_X64': {'en':'This program requires 64-bit Windows 10 or 11.','pl':'Ten program wymaga 64-bitowego Windows 10 lub 11.','de':'Dieses Programm benötigt Windows 10 oder 11 (64 Bit).','fr':'Ce programme nécessite Windows 10 ou 11 en 64 bits.','es':'Este programa requiere Windows 10 u 11 de 64 bits.','it':'Questo programma richiede Windows 10 o 11 a 64 bit.','pt':'Este programa requer Windows 10 ou 11 de 64 bits.','nl':'Dit programma vereist 64-bits Windows 10 of 11.','cs':'Tento program vyžaduje 64bitový Windows 10 nebo 11.','sk':'Tento program vyžaduje 64-bitový Windows 10 alebo 11.','uk':'Для програми потрібна 64-бітна Windows 10 або 11.','ru':'Для программы нужна 64-разрядная Windows 10 или 11.','tr':'Bu program 64 bit Windows 10 veya 11 gerektirir.','zh':'本程序需要 64 位 Windows 10 或 11。'},
 'M_SHORTCUT': {'en':'Internet TV with a TV guide','pl':'Telewizja internetowa z przewodnikiem TV','de':'Internet-TV mit TV-Guide','fr':'TV par Internet avec guide TV','es':'TV por Internet con guía de TV','it':'TV via Internet con guida TV','pt':'TV pela Internet com guia de TV','nl':'Internet-tv met tv-gids','cs':'Internetová televize s TV průvodcem','sk':'Internetová televízia s TV sprievodcom','uk':'Інтернет-телебачення з телепрограмою','ru':'Интернет-телевидение с телепрограммой','tr':'TV rehberli internet televizyonu','zh':'带电视指南的网络电视'},
}
lines = []
for k, v in T.items():
    for code, L, _ in LANGS:
        name = N[code]
        if k == 'T_FINISH_TEXT_X': lines.append(f'LangString T_FINISH_TEXT ${{LANG_{L}}} "{name} {v[code]}"')
        elif k == 'T_RUN_X': lines.append(f'LangString T_RUN ${{LANG_{L}}} "{v[code]} {name}"')
        else: lines.append(f'LangString {k} ${{LANG_{L}}} "{v[code]}"')
for code, L, _ in LANGS:
    lines.append(f'LangString APPTITLE ${{LANG_{L}}} "{N[code]}"'); lines.append(f'LangString T_WELCOME ${{LANG_{L}}} "{N[code]}"')
links_del = '\n'.join(f'  Delete "$SMPROGRAMS\\{N[c]}.lnk"' for c, _, _ in LANGS)
tpl = open(os.path.join(ROOT, 'tools', 'iptv.nsi.in'), encoding='utf-8').read()
out = tpl.replace('@LANGS@', '\n'.join(f'!insertmacro MUI_LANGUAGE "{n}"' for _, _, n in LANGS)).replace('@STRINGS@', '\n'.join(lines)).replace('@DELLINKS@', links_del)
open(os.path.join(ROOT, 'desktop', 'installer', 'iptv.nsi'), 'w', encoding='utf-8-sig').write(out)
print('ok')
