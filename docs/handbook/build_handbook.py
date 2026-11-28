#!/usr/bin/env python3
"""Build BeoSound5c-Owners-Handbook.pdf (ReportLab).

Usage: python3 build_handbook.py [output.pdf]
Edit the text in this file and re-run; keep it in step with system/README.md.
"""
import sys
from reportlab.lib.pagesizes import A4
from reportlab.lib.colors import Color, black, white
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import (BaseDocTemplate, PageTemplate, Frame, Paragraph,
                                Spacer, Table, TableStyle, PageBreak, Flowable,
                                KeepTogether, NextPageTemplate)

OUT = sys.argv[1] if len(sys.argv) > 1 else "BeoSound5c-Owners-Handbook.pdf"
EDITION = "NOVEMBER 2026"

INK = Color(0.102, 0.102, 0.102)
GREY = Color(0.4, 0.4, 0.4)
LIGHT = Color(0.6, 0.6, 0.6)
PALE = Color(0.733, 0.733, 0.733)
RULE = Color(0.8, 0.8, 0.8)
CODEBG = Color(0.949, 0.949, 0.949)

W, H = A4
LM, RM = 57, W - 57
CW = RM - LM

body = ParagraphStyle("body", fontName="Helvetica", fontSize=9.5, leading=14.5,
                      textColor=INK, spaceAfter=5)
small = ParagraphStyle("small", parent=body, fontSize=8.5, leading=12, spaceAfter=0)
smallb = ParagraphStyle("smallb", parent=small, fontName="Helvetica-Bold")
h1 = ParagraphStyle("h1", fontName="Helvetica", fontSize=15, leading=19,
                    textColor=INK, spaceBefore=8, spaceAfter=4)
code = ParagraphStyle("code", fontName="Courier", fontSize=8, leading=12,
                      textColor=INK, backColor=CODEBG, borderPadding=(5, 6, 5, 6),
                      spaceBefore=5, spaceAfter=9, leftIndent=0)
cell_code = ParagraphStyle("cellcode", parent=small, fontName="Courier", fontSize=8)
caption = ParagraphStyle("cap", fontName="Helvetica-Oblique", fontSize=7.5, leading=10,
                         textColor=GREY, spaceBefore=4, spaceAfter=14)
footer = ParagraphStyle("foot", fontName="Helvetica", fontSize=7, leading=10.5,
                        textColor=GREY)


def P(t, s=body):
    return Paragraph(t, s)


def C(t):
    """Code block: keep runs of spaces."""
    import re
    return Paragraph(re.sub(r"  +", lambda m: "&nbsp;" * len(m.group()), t), code)


def mono(t):
    return f'<font face="Courier" size="8">{t}</font>'


class Label(Flowable):
    """Letter-spaced section label with a rule underneath."""
    def __init__(self, text, space_before=14):
        super().__init__()
        self.text, self.sb = text.upper(), space_before

    def wrap(self, aw, ah):
        return CW, self.sb + 16

    def draw(self):
        c = self.canv
        c.saveState()
        c.setFont("Helvetica-Bold", 7.5)
        c.setFillColor(LIGHT)
        t = c.beginText(0, 7)
        t.setCharSpace(2.6)
        t.textOut(self.text)
        c.drawText(t)
        c.restoreState()
        c.setStrokeColor(INK)
        c.setLineWidth(0.8)
        c.line(0, 0, CW, 0)


def rows_table(rows, widths, first_bold=True, code_first=False):
    data = []
    for r in rows:
        a = Paragraph(r[0], cell_code if code_first else (smallb if first_bold else small))
        data.append([a] + [Paragraph(x, small) for x in r[1:]])
    t = Table(data, colWidths=widths)
    t.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LINEBELOW", (0, 0), (-1, -1), 0.4, RULE),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
    ]))
    return t


def fault_table(rows):
    head = [Paragraph(f'<font color="white"><b>{h}</b></font>', small)
            for h in ("Symptom", "Likely cause", "Fix")]
    data = [head] + [[Paragraph(a, small), Paragraph(b, small), Paragraph(c, cell_code)]
                     for a, b, c in rows]
    t = Table(data, colWidths=[CW * 0.26, CW * 0.27, CW * 0.47])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), black),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LINEBELOW", (0, 1), (-1, -1), 0.4, RULE),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
    ]))
    return t


class Diagram(Flowable):
    """Kitchen → rooms → phones box diagram."""
    def wrap(self, aw, ah):
        return CW, 82

    def box(self, x, y, w, h, title, lines, dark=False):
        c = self.canv
        c.setLineWidth(0.8)
        c.setStrokeColor(INK)
        c.setFillColor(black if dark else white)
        c.rect(x, y, w, h, fill=1, stroke=1)
        c.setFillColor(white if dark else INK)
        c.setFont("Helvetica-Bold", 6.5)
        c.drawCentredString(x + w / 2, y + h - 11, title)
        c.setFont("Helvetica", 5.5)
        c.setFillColor(PALE if dark else GREY)
        for i, ln in enumerate(lines):
            c.drawCentredString(x + w / 2, y + h - 21 - i * 7.5, ln)

    def draw(self):
        c = self.canv
        self.box(0, 2, 150, 78, "KITCHEN — BEOSOUND 5c",
                 ["Raspberry Pi inside the original", "BeoMaster cabinet",
                  "Screen + wheel · Spotify + AirPlay", "Central audio server",
                  "Phone control page"], dark=True)
        self.box(197, 44, 116, 36, "ROOM 2", ["Raspberry Pi + amplifier"])
        self.box(197, 2, 116, 36, "ROOM 3", ["Raspberry Pi + amplifier"])
        self.box(374, 2, 107, 78, "ANY PHONE",
                 ["Spotify or AirPlay: pick", "BeoSound 1 / 2 / 3", "",
                  "Browser:", "beosound.home"])
        c.setStrokeColor(INK)
        c.setLineWidth(0.8)
        c.line(150, 41, 197, 41)
        c.setFont("Helvetica", 5)
        c.setFillColor(GREY)
        c.drawCentredString(173, 45, "network")
        c.setDash(2, 2)
        c.line(313, 41, 374, 41)
        c.setDash()
        c.drawCentredString(343, 45, "wi-fi")


def first_page(c, doc):
    c.saveState()
    c.setFillColor(black)
    c.rect(0, H - 119, W, 119, fill=1, stroke=0)
    c.setFillColor(white)
    c.setFont("Helvetica", 24)
    c.saveState()
    t = c.beginText(LM - 6, H - 68)
    t.setCharSpace(7)
    t.textOut("BEOSOUND 5C")
    c.drawText(t)
    c.restoreState()
    c.setFont("Helvetica", 7)
    c.setFillColor(PALE)
    c.drawString(LM - 6, H - 92, "MULTI-ROOM MUSIC SYSTEM  ·  OWNER’S HANDBOOK")
    c.setFont("Helvetica", 6.5)
    c.drawRightString(RM, H - 92, EDITION)
    page_number(c, doc)
    c.restoreState()


def later_pages(c, doc):
    c.saveState()
    c.setFillColor(black)
    c.rect(0, H - 40, W, 40, fill=1, stroke=0)
    c.setFillColor(white)
    c.setFont("Helvetica", 9)
    c.saveState()
    t = c.beginText(51, H - 25)
    t.setCharSpace(4)
    t.textOut("BEOSOUND 5C")
    c.drawText(t)
    c.restoreState()
    c.setFont("Helvetica", 6.5)
    c.setFillColor(PALE)
    c.drawRightString(RM, H - 25, "OWNER’S HANDBOOK")
    page_number(c, doc)
    c.restoreState()


def page_number(c, doc):
    c.setFont("Helvetica", 6.5)
    c.setFillColor(PALE)
    c.drawCentredString(W / 2, 30, str(doc.page))


def story():
    s = []
    # ── Page 1 ──
    s += [Spacer(1, 50), Label("Welcome", 0), P("What you have inherited", h1),
          P("The silver unit in the kitchen looks like a Bang &amp; Olufsen BeoSound 5 from 2009, and the "
            "screen, aluminium wheel and laser pointer are original. Inside, the ageing computer has been "
            "replaced with a modern Raspberry Pi running open-source software. It streams Spotify, AirPlay and "
            "internet radio, and it feeds synchronised music to small Raspberry Pi players connected to "
            "amplifiers in other rooms. Everything runs locally in the house; there are no subscriptions to "
            "keep alive other than Spotify itself."),
          P("This handbook has two halves: the first part is for everyday use and simple fixes, and the "
            "appendix is for an engineer or confident tinkerer."),
          Label("Keys to the system"),
          rows_table([["Kitchen unit login (user)", "____________________"],
                      ["Kitchen unit login (password)", "____________________"],
                      ["Room Pi logins", "____________________"],
                      ["Previous owner (questions welcome)", "____________________"]],
                     [CW * 0.37, CW * 0.63]),
          Spacer(1, 6),
          P("The three Spotify receivers (BeoSound 1, 2 and 3) are currently linked to the previous owner’s "
            "Spotify account. To adopt them: open the Spotify app on your phone while on the house wi-fi, play "
            "any song, tap the devices icon and choose BeoSound 1. You will be asked to take over the device "
            "with your own account. Repeat for BeoSound 2 and 3. Nothing else needs changing."),
          P("Spotify only lets home-built systems like this one read playlists you own or collaborate on. "
            "Spotify’s own mixes (Discover Weekly, Daily Mix) and playlists you follow from other people "
            "will not appear on the kitchen screen. To get one on, open it in the Spotify app, select all "
            "songs and add them to a playlist of your own."),
          PageBreak()]

    # ── Page 2 ──
    s += [Label("Part one — everyday use", 0), P("The kitchen unit", h1),
          P("<b>The laser pointer</b> (the arm on the right) moves between menu items as you swing it. "
            "<b>The large wheel</b> scrolls within a page. <b>The volume ring</b> (outer ring) adjusts loudness. "
            "<b>GO</b> (the button under the pointer) selects. The screen menus are:"),
          rows_table([
              ["PLAYING", "What is playing now, with album artwork or the station logo."],
              ["SPOTIFY", "Your own Spotify playlists; GO plays a song. The wheel scrolls, the pointer changes level."],
              ["RADIO", "Internet radio: a BBC folder, favourites, and stations by country, genre or language. "
                        "GO plays a station."],
              ["SECURITY / SURF", "Camera and surf-cam pages tied to the previous owner’s accounts and feeds. "
                                  "Safe to ignore; an engineer can remove them (appendix)."],
              ["VOLUME", "Every room in one place. Wheel picks a room, volume ring sets its level, GO mutes it, "
                         "and the ‹ › buttons choose what that room listens to (BeoSound 1, 2, 3 or AirPlay)."],
              ["SYSTEM", "Settings and status."]],
              [CW * 0.2, CW * 0.8]),
          Label("Music in other rooms"),
          P("The house appears in the Spotify app as <b>three separate speakers</b>: BeoSound 1, BeoSound 2 and "
            "BeoSound 3. Each is an independent music channel. iPhones, iPads and Macs also see an AirPlay "
            "speaker called <b>BeoSound</b>, which is a fourth channel. Any room can be pointed at any channel, so "
            "the kitchen can play jazz on BeoSound 1 while a bedroom plays something else on BeoSound 2."),
          P("The easiest way to run the house is the <b>phone control page</b>. On the house wi-fi, open a "
            "browser and type the address in full the first time:"),
          P("http://beosound.home", code),
          P("It has four tabs: <b>Volume</b> (every room’s level and mute), <b>Sources</b> (Spotify or Radio "
            "on the kitchen unit, and which channel each room plays), <b>Radio</b> (browse and play stations) and "
            "<b>System</b> (status and restart). Use <i>Add to Home Screen</i> to keep it as an app. If the "
            "name ever stops working, " + mono("http://192.168.0.130") + " reaches the same page."),
          Label("If it misbehaves — try these first"),
          rows_table([
              ["1", "<b>Screen frozen or showing an error.</b> Unplug the kitchen unit at the wall, wait ten "
                    "seconds, plug back in. It takes about a minute to return. (It also restarts itself every "
                    "night at 4am.)"],
              ["2", "<b>One room silent.</b> Check it isn’t muted on the phone page or VOLUME screen. "
                    "If not, power-cycle that room’s Raspberry Pi (small box near the amplifier)."],
              ["3", "<b>Spotify can’t see the BeoSounds.</b> Make sure your phone is on the house wi-fi, then "
                    "force-close and reopen the Spotify app. If still missing, do fix 1."],
              ["4", "<b>Phone page won’t open.</b> Check the phone is on the house wi-fi and any VPN is off. "
                    "On Android, set Settings › Private DNS to Automatic. Or use the number address above."],
              ["5", "<b>Everything is broken.</b> Restart the wi-fi router, wait two minutes, then do fix 1. If "
                    "that fails, it’s appendix time, or call the number on page 1."]],
              [CW * 0.05, CW * 0.95], first_bold=True),
          PageBreak()]

    # ── Page 3 ──
    s += [Label("Part one — continued", 0), P("How the system fits together", h1), Spacer(1, 6),
          Diagram(),
          P("Music is decoded in the kitchen unit and streamed over the home network to each room, perfectly "
            "in sync.", caption),
          P("The kitchen Pi does all the thinking: it runs the screen, hosts the three Spotify receivers and the "
            "AirPlay receiver, serves the phone control page, and acts as the audio server (a system called "
            "<b>Snapcast</b>) that streams to every room over the network. The room Pis are deliberately dumb: "
            "each one just receives its stream and plays it through the attached amplifier. If a room Pi ever "
            "dies, any Raspberry Pi with the Snapcast client software can replace it in twenty minutes (appendix)."),
          P("Original B&amp;O amplifiers on the old MasterLink wiring still work as a separate legacy system (the "
            "downstairs BeoVision distributes its own sound to them); they are not connected to the streaming "
            "system."),
          Label("Locations"),
          rows_table([
              ["Kitchen unit", "Inside the BeoSound 5 cabinet (hostname: raspberrypi1, address 192.168.0.130)"],
              ["Room 2 player", "____________________ (hostname: raspberrypi2)"],
              ["Room 3 player", "____________________ (hostname: raspberrypi3)"],
              ["Router", "UniFi gateway at 192.168.0.1. It holds the DNS record that makes beosound.home work."]],
              [CW * 0.2, CW * 0.8]),
          PageBreak()]

    # ── Page 4 ──
    s += [Label("Part two — technical appendix", 0), P("For the engineer", h1),
          P("All three players run Raspberry Pi OS. The kitchen unit (<b>raspberrypi1</b>, a Pi 5 with a "
            "Raspberry Pi DAC Pro HAT and the original BeoSound 5 screen on HDMI) runs a heavily customised fork "
            "of the open-source <b>beosound5c</b> project. The complete source, installer and configuration, "
            "everything needed to rebuild the kitchen unit from a blank SD card, lives at:"),
          C("https://github.com/nv0id/beosound5c  (branch: mobile-web)"),
          P("The repository’s <b>system/README.md</b> documents the full architecture and every deviation "
            "from stock. Rebuild = flash Raspberry Pi OS, clone the repo, then:"),
          C("sudo ./install/install.sh            # full install<br/>"
            "sudo ./install/install.sh snapcast   # multi-room layer + AirPlay<br/>"
            "sudo ./install/install.sh mobile     # phone control page (nginx)"),
          P("Then on the router add a local DNS host record: <b>beosound.home → 192.168.0.130</b>."),
          Label("Software stack on raspberrypi1"),
          rows_table([
              ["beo-* services", "The UI (Chromium kiosk), input handling, media router, sources and player: a "
                                 "family of systemd units. " + mono("systemctl status 'beo-*'")],
              ["go-librespot ×3", "Spotify Connect receivers BeoSound 1/2/3 (beo-librespot, -2, -3). "
                                       "Configs in /etc/beosound5c/librespot*/"],
              ["snapserver", "Audio server; captures the three receivers via ALSA loopback subdevices, runs the "
                             "AirPlay receiver (shairport-sync), streams to all rooms. Config: /etc/snapserver.conf"],
              ["snapclient", "One per room (incl. kitchen, hostID raspberrypi1 → DAC HAT hw:CARD=Pro). Room "
                             "Pis run only this. Config: /etc/default/snapclient"],
              ["nginx", "Phone control page on port 80: serves web/mobile/ and passes /api/ calls to the local "
                        "services and snapserver. LAN only (192.168.0.0/24). Old snapweb page still on :1780."],
              ["zram + reboot", "Compressed swap and a full reboot every night at 04:00 keep the 1GB Pi healthy."]],
              [CW * 0.2, CW * 0.8], code_first=True),
          Label("Access"),
          C("ssh ____________@raspberrypi1.local   # password: ____________"),
          P("App code: " + mono("~/beosound5c") + " (a git checkout of the repo above). Device config: "
            + mono("/etc/beosound5c/config.json") + ". Secrets: " + mono("/etc/beosound5c/secrets.env")
            + " (previous owner’s API keys; the SECURITY and SURF menu pages depend on these and can be "
            "retired by deleting their entries from the " + mono("menu") + " section of config.json, then "
            + mono("sudo systemctl restart beo-router beo-ui") + ")."),
          PageBreak()]

    # ── Page 5 ──
    s += [Label("Part two — continued", 0), P("Fault finding", h1), Spacer(1, 4),
          fault_table([
              ("Screen black / “Aw, Snap!”", "Chromium renderer crashed (1GB RAM)",
               "sudo systemctl restart beo-ui"),
              ("Screen up, menus dead", "Router or input service down",
               "sudo systemctl restart beo-router beo-input"),
              ("Spotify device missing from app", "Receiver service stopped",
               "sudo systemctl restart beo-librespot beo-librespot2 beo-librespot3"),
              ("Playlists missing on SPOTIFY", "Not yours (Spotify only shares owned playlists), or list not "
               "refreshed", "Copy into your own playlist, then: curl -X POST localhost:8771/command "
               "-d '{\"command\":\"refresh_playlists\"}'"),
              ("Phone page won’t load", "nginx stopped, or DNS record missing on the router",
               "sudo systemctl restart nginx — check beosound.home → 192.168.0.130 on the router"),
              ("A room is silent", "Its snapclient lost the server, or muted",
               "On that room’s Pi: sudo systemctl restart snapclient, or unmute on the phone page"),
              ("All rooms silent, kitchen plays", "snapserver down", "sudo systemctl restart snapserver"),
              ("Song select does nothing", "go-librespot not attached yet",
               "sudo systemctl restart beo-player-local"),
              ("Anything else", "Read the journal", "journalctl -u &lt;service&gt; -n 50")]),
          Label("Replacing a room player"),
          P("Any Raspberry Pi (any model, any RAM) can become a room player: flash Raspberry Pi OS Lite, then:"),
          P("sudo apt install snapclient<br/>"
            "echo 'SNAPCLIENT_OPTS=\"-h raspberrypi1.local --hostID &lt;room-name&gt;\"' | sudo tee "
            "/etc/default/snapclient<br/>sudo systemctl enable --now snapclient", code),
          P("The new room appears automatically on the kitchen VOLUME screen and the phone page. Nothing needs "
            "configuring on the kitchen unit."),
          Spacer(1, 18),
          HR(),
          P("Built on the open-source beosound5c project (beosound5c.com) with Snapcast, go-librespot, "
            "shairport-sync and Raspberry Pi OS. This document and the GitHub repository together contain "
            "everything needed to keep the system alive indefinitely. Be kind to it: the aluminium is 2009, even "
            "if the brains are not.", footer)]
    return s


class HR(Flowable):
    def wrap(self, aw, ah):
        return CW, 8

    def draw(self):
        self.canv.setStrokeColor(RULE)
        self.canv.setLineWidth(0.5)
        self.canv.line(0, 6, CW, 6)


def build(path):
    doc = BaseDocTemplate(path, pagesize=A4, leftMargin=LM, rightMargin=W - RM,
                          title="BeoSound 5c Owner's Handbook", author="Previous owner")
    f1 = Frame(LM, 50, CW, H - 119 - 50 - 20, id="f1", leftPadding=0, rightPadding=0,
               topPadding=0, bottomPadding=0)
    f2 = Frame(LM, 50, CW, H - 40 - 50 - 28, id="f2", leftPadding=0, rightPadding=0,
               topPadding=0, bottomPadding=0)
    doc.addPageTemplates([PageTemplate("first", [f1], onPage=first_page, autoNextPageTemplate="later"),
                          PageTemplate("later", [f2], onPage=later_pages)])
    doc.build(story())


if __name__ == "__main__":
    build(OUT)
    print("wrote", OUT)
