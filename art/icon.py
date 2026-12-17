"""Ikona i animacja IPTV by Paker (rysowane wektorowo, przezroczyste tło)."""
import cairocffi as cairo, math, sys, os
OUT = os.path.dirname(os.path.abspath(__file__))
S = 512
ORANGE = (0.94, 0.54, 0.14)

def rrect(c, x, y, w, h, r):
    c.new_sub_path(); c.arc(x+w-r, y+r, r, -math.pi/2, 0); c.arc(x+w-r, y+h-r, r, 0, math.pi/2)
    c.arc(x+r, y+h-r, r, math.pi/2, math.pi); c.arc(x+r, y+r, r, math.pi, 1.5*math.pi); c.close_path()

def glow(c, draw, color, width, layers=((14, .10), (8, .18), (4, .35))):
    for w, a in layers:
        c.set_source_rgba(*color, a); c.set_line_width(width + w); draw(); c.stroke()
    c.set_source_rgb(*color); c.set_line_width(width); draw(); c.stroke()

def bicep(c, x, y, s, color, a=1.0):
    """Znak Paker: napięty biceps (kontur)."""
    c.save(); c.translate(x, y); c.scale(s, s)
    def p():
        c.move_to(28, 30); c.curve_to(10, 34, -14, 34, -24, 26)          # spód ramienia
        c.curve_to(-36, 16, -40, -8, -34, -22)                             # zewnętrzna strona przedramienia
        c.curve_to(-32, -32, -24, -38, -16, -36)                           # pięść
        c.curve_to(-6, -34, -4, -26, -10, -22)
        c.curve_to(-16, -18, -18, -10, -16, -2)                            # wewnętrzna strona
        c.curve_to(-8, -18, 18, -22, 30, -6)                               # biceps
        c.curve_to(38, 4, 38, 22, 28, 30)
        c.close_path()
        c.move_to(-26, -26); c.curve_to(-22, -24, -18, -26, -16, -30)      # palce
    c.set_line_join(cairo.LINE_JOIN_ROUND); c.set_line_cap(cairo.LINE_CAP_ROUND)
    glow(c, p, color, 4.2, ((10, .12*a), (5, .25*a)))
    c.restore()

def frame(t=None):
    """t=None: ikona statyczna; t w [0,1): klatka animacji."""
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, S, S); c = cairo.Context(surf)
    ph = 0.0 if t is None else t
    # cień
    c.save(); c.translate(256, 462); c.scale(1, .14); c.arc(0, 0, 210, 0, 2*math.pi); c.restore()
    g = cairo.RadialGradient(256, 462, 0, 256, 462, 210); g.add_color_stop_rgba(0, 0, 0, 0, .35); g.add_color_stop_rgba(1, 0, 0, 0, 0); c.set_source(g); c.fill()
    # fale sygnału nad telewizorem (antena)
    ax, ay = 256, 118
    c.set_line_cap(cairo.LINE_CAP_ROUND)
    for k in range(3):
        if t is None: a = 1.0 - k*0.18
        else: a = 0.25 + 0.75*max(0.0, math.sin(math.pi*((ph*3 - k*0.33) % 1.0)))
        r = 46 + k*34
        def arcs(r=r):
            c.new_sub_path(); c.arc(ax, ay, r, math.radians(222), math.radians(318))
        glow(c, arcs, ORANGE, 7, ((12, .10*a), (6, .22*a)))
        c.set_source_rgba(1, .9, .75, .0); c.stroke()
        c.set_source_rgba(*ORANGE, a); c.set_line_width(7); arcs(); c.stroke()
    # nadajnik
    g = cairo.RadialGradient(ax, ay, 0, ax, ay, 22); g.add_color_stop_rgba(0, 1, .9, .7, 1); g.add_color_stop_rgba(.4, *ORANGE, .9); g.add_color_stop_rgba(1, *ORANGE, 0)
    c.set_source(g); c.arc(ax, ay, 22, 0, 2*math.pi); c.fill()
    c.set_source_rgb(1, .93, .82); c.arc(ax, ay, 6, 0, 2*math.pi); c.fill()
    # telewizor
    mx, my, mw, mh = 40, 150, 432, 262
    rrect(c, mx, my+7, mw, mh, 26); c.set_source_rgba(0, 0, 0, .35); c.fill()
    rrect(c, mx, my, mw, mh, 26)
    g = cairo.LinearGradient(0, my, 0, my+mh); g.add_color_stop_rgb(0, .25, .27, .32); g.add_color_stop_rgb(1, .10, .11, .14); c.set_source(g); c.fill()
    rrect(c, mx+2, my+2, mw-4, mh-4, 24); c.set_source_rgba(1, 1, 1, .10); c.set_line_width(2); c.stroke()
    sx, sy, sw, sh = mx+16, my+16, mw-32, mh-32
    rrect(c, sx, sy, sw, sh, 12)
    g = cairo.LinearGradient(sx, sy, sx+sw, sy+sh); g.add_color_stop_rgb(0, .06, .22, .40); g.add_color_stop_rgb(1, .03, .09, .20); c.set_source(g); c.fill()
    # siatka przewodnika (EPG) na ekranie
    c.save(); rrect(c, sx, sy, sw, sh, 12); c.clip()
    rows = [(0.0, .42), (.47, .30), (.80, .2)]
    for i in range(4):
        y = sy + 18 + i*52
        c.set_source_rgba(.35, .70, 1, .30); rrect(c, sx+16, y, 44, 38, 6); c.fill()
        x = sx + 70
        for j, (o, w) in enumerate(rows):
            ww = (sw-86) * w * (1.0 if (i+j) % 2 else .85)
            c.set_source_rgba(.35, .70, 1, .14 + (.10 if j == 0 else 0)); rrect(c, x, y, ww - 8, 38, 6); c.fill()
            x += ww
    # linia „teraz”
    nx = sx + 70 + (sw-86)*(.30 + (0 if t is None else .18*ph))
    c.set_source_rgba(*ORANGE, .9); c.set_line_width(3); c.move_to(nx, sy+8); c.line_to(nx, sy+sh-8); c.stroke()
    # połysk
    c.move_to(sx, sy); c.line_to(sx+sw*.55, sy); c.line_to(sx+sw*.25, sy+sh); c.line_to(sx, sy+sh); c.close_path()
    c.set_source_rgba(1, 1, 1, .05); c.fill()
    c.restore()
    # przycisk odtwarzania (świecący)
    pc, pr = (256, 281), 64
    pulse = 1.0 if t is None else 0.92 + 0.08*math.sin(2*math.pi*ph)
    c.save(); c.translate(*pc); c.scale(pulse, pulse)
    c.arc(0, 0, pr, 0, 2*math.pi); c.set_source_rgba(.04, .06, .10, .78); c.fill()
    def ring(): c.new_sub_path(); c.arc(0, 0, pr, 0, 2*math.pi)
    glow(c, ring, ORANGE, 6)
    def tri():
        c.move_to(-20, -30); c.line_to(32, 0); c.line_to(-20, 30); c.close_path()
    c.set_line_join(cairo.LINE_JOIN_ROUND)
    tri(); c.set_source_rgb(*ORANGE); c.fill_preserve(); c.set_source_rgba(1, .85, .6, .9); c.set_line_width(3); c.stroke()
    c.restore()
    # znak Paker w rogu ekranu
    bicep(c, sx+sw-44, sy+sh-38, .62, ORANGE)
    # nóżki
    for fx, d in ((mx+86, -1), (mx+mw-86, 1)):
        c.move_to(fx-10, my+mh-4); c.line_to(fx+10, my+mh-4); c.line_to(fx+10+d*22, my+mh+30); c.line_to(fx-10+d*22, my+mh+30); c.close_path()
        g = cairo.LinearGradient(0, my+mh, 0, my+mh+30); g.add_color_stop_rgb(0, .12, .13, .16); g.add_color_stop_rgb(1, .24, .26, .30); c.set_source(g); c.fill()
    return surf

if __name__ == '__main__':
    from PIL import Image
    import io
    def pil(s):
        b = io.BytesIO(); s.write_to_png(b); b.seek(0); return Image.open(b).convert('RGBA')
    icon = pil(frame()); icon.save(os.path.join(OUT, 'icon.png'))
    N = 24
    fr = [pil(frame(i / N)).resize((256, 256), Image.LANCZOS) for i in range(N)]
    fr[0].save(os.path.join(OUT, 'icon-anim.webp'), save_all=True, append_images=fr[1:], duration=70, loop=0, lossless=False, quality=88, method=4)
    icon.save(os.path.join(OUT, 'icon.ico'), sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    # instalator: welcome (328x628, 4 klatki) i nagłówek (150x57)
    def panel(im, w, h, size, y):
        bg = Image.new('RGBA', (w, h), (15, 20, 32, 255)); ic = im.resize((size, size), Image.LANCZOS)
        bg.alpha_composite(ic, ((w-size)//2, y)); return bg.convert('RGB')
    INS = os.path.join(OUT, 'installer'); os.makedirs(INS, exist_ok=True)
    panel(icon, 328, 628, 280, 150).save(os.path.join(INS, 'welcome.bmp'))
    for i, k in enumerate((0, 4, 8, 12)): panel(pil(frame(k / N)), 328, 628, 280, 150).save(os.path.join(INS, f'welcome-{i+1}.bmp'))
    hb = Image.new('RGBA', (150, 57), (255, 255, 255, 255)); hb.alpha_composite(icon.resize((52, 52), Image.LANCZOS), (94, 2)); hb.convert('RGB').save(os.path.join(INS, 'header.bmp'))
    # Android: ikona i baner Android TV (320x180)
    icon.resize((192, 192), Image.LANCZOS).save(os.path.join(OUT, 'ic_launcher.png'))
    ban = Image.new('RGBA', (320, 180), (15, 20, 32, 255)); ban.alpha_composite(icon.resize((150, 150), Image.LANCZOS), (10, 15))
    from PIL import ImageDraw, ImageFont
    d = ImageDraw.Draw(ban)
    try: f1 = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 34); f2 = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 18)
    except Exception: f1 = f2 = ImageFont.load_default()
    d.text((168, 58), 'IPTV', font=f1, fill=(240, 138, 36)); d.text((170, 102), 'by Paker', font=f2, fill=(220, 226, 238))
    ban.convert('RGB').save(os.path.join(OUT, 'banner.png'))
    print('ok')
