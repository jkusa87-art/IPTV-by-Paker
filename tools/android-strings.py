#!/usr/bin/env python3
"""Tworzy android/app/src/main/res/values*/strings.xml (14 języków)."""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAMES = json.load(open(os.path.join(ROOT, 'i18n', 'names.json'), encoding='utf-8'))
L = ['en','pl','de','fr','es','it','pt','nl','cs','sk','uk','ru','tr','zh']
S = {
 'saved': ['Saved to Downloads, in the “IPTV by Paker” folder','Zapisano w Pobranych, w folderze „IPTV by Paker”','In Downloads im Ordner „IPTV by Paker“ gespeichert','Enregistré dans Téléchargements, dossier « IPTV by Paker »','Guardado en Descargas, carpeta «IPTV by Paker»','Salvato in Download, cartella “IPTV by Paker”','Salvo em Downloads, na pasta “IPTV by Paker”','Opgeslagen in Downloads, in de map ‘IPTV by Paker’','Uloženo do Stažených souborů, složka „IPTV by Paker“','Uložené do Stiahnutých súborov, priečinok „IPTV by Paker“','Збережено в Завантаженнях, тека «IPTV by Paker»','Сохранено в Загрузках, папка «IPTV by Paker»','İndirilenler’de “IPTV by Paker” klasörüne kaydedildi','已保存到“下载”中的“IPTV by Paker”文件夹'],
 'save_failed': ['Could not save the file','Nie udało się zapisać pliku','Datei konnte nicht gespeichert werden','Impossible d’enregistrer le fichier','No se pudo guardar el archivo','Impossibile salvare il file','Não foi possível salvar o arquivo','Bestand opslaan mislukt','Soubor se nepodařilo uložit','Súbor sa nepodarilo uložiť','Не вдалося зберегти файл','Не удалось сохранить файл','Dosya kaydedilemedi','无法保存文件'],
 'no_app': ['No app can open this','Brak aplikacji, która to otworzy','Keine App kann das öffnen','Aucune application ne peut ouvrir ceci','Ninguna aplicación puede abrir esto','Nessuna app può aprirlo','Nenhum app pode abrir isto','Geen app kan dit openen','Žádná aplikace to neotevře','Žiadna aplikácia to neotvorí','Немає програми, що це відкриє','Нет приложения, которое это откроет','Bunu açabilecek uygulama yok','没有可打开此内容的应用'],
 'w_last': ['Last watched','Ostatnio oglądany','Zuletzt gesehen','Dernière regardée','Último visto','Ultimo visto','Último visto','Laatst bekeken','Naposledy sledovaný','Naposledy sledovaný','Останній перегляд','Последний просмотр','Son izlenen','最近观看'],
 'w_about': ['Your favourite channels','Twoje ulubione kanały','Ihre Lieblingssender','Vos chaînes favorites','Tus canales favoritos','I tuoi canali preferiti','Os seus canais favoritos','Je favoriete zenders','Vaše oblíbené kanály','Vaše obľúbené kanály','Ваші улюблені канали','Ваши избранные каналы','Favori kanallarınız','您收藏的频道'],
 'w_empty': ['Add favourites in the app','Dodaj ulubione w programie','Favoriten in der App hinzufügen','Ajoutez des favoris dans l’application','Añade favoritos en la aplicación','Aggiungi preferiti nell’app','Adicione favoritos na aplicação','Voeg favorieten toe in de app','Přidejte oblíbené v aplikaci','Pridajte obľúbené v aplikácii','Додайте улюблені в програмі','Добавьте избранное в приложении','Uygulamada favori ekleyin','请在应用中添加收藏'],
 'w_watch': ['Watch','Oglądaj','Ansehen','Regarder','Ver','Guarda','Ver','Kijken','Sledovat','Sledovať','Дивитися','Смотреть','İzle','观看'],
}
def esc(s): return s.replace('&','&amp;').replace('<','&lt;').replace("'", "\\'").replace('"','\\"')
for i, l in enumerate(L):
    d = os.path.join(ROOT, 'android/app/src/main/res', 'values' if l == 'en' else 'values-' + l)
    os.makedirs(d, exist_ok=True)
    rows = [f'    <string name="app_name">{esc(NAMES[l])}</string>'] + [f'    <string name="{k}">{esc(v[i])}</string>' for k, v in S.items()]
    open(os.path.join(d, 'strings.xml'), 'w', encoding='utf-8').write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n' + '\n'.join(rows) + '\n</resources>\n')
print('ok')
