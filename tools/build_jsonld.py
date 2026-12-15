#!/usr/bin/env python3
"""Generate (and optionally validate) the schema.org JSON-LD of every page.

The structured data is read from what each page shows: menu prices, FAQ
questions and answers, headings, breadcrumbs, images and publication dates.
Change the HTML, re-run this script, and the JSON-LD follows.

    python3 tools/build_jsonld.py                 # rewrite the JSON-LD block in every page
    python3 tools/build_jsonld.py --check         # rewrite, then validate
    python3 tools/build_jsonld.py --check-only    # validate what is committed, write nothing

Validation parses every block, resolves every @id reference, and, when a
schema.org vocabulary file is given with --vocab (schemaorg-current-https.jsonld
from github.com/schemaorg/schemaorg, data/releases/<version>/), checks every
type, every property, each property's domain and the type of each nested node
against that vocabulary.

Each page carries one placeholder in its <head>:
    <script type="application/ld+json" id="structured-data">…</script>

Requires beautifulsoup4 (pip install beautifulsoup4).
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

try:
    from bs4 import BeautifulSoup
except ImportError:  # pragma: no cover
    sys.exit("build_jsonld.py needs beautifulsoup4: pip install beautifulsoup4")

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://kutskurls.com"
SALON = f"{SITE}/#salon"
WEBSITE = f"{SITE}/#website"
LOGO = f"{SITE}/#logo"
CATALOG = f"{SITE}/services#catalog"
MODIFIED = "2026-12-15"

PAGES = {
    "index.html": "/",
    "services.html": "/services",
    "about.html": "/about",
    "faq.html": "/faq",
    "service-categories.html": "/service-categories",
    "keratin-or-repair.html": "/keratin-or-repair",
    "rebonding-vs-digital-perm.html": "/rebonding-vs-digital-perm",
}

BLOCK_RE = re.compile(
    r'(<script type="application/ld\+json" id="structured-data">)(.*?)(</script>)', re.S
)

WEB_PLATFORMS = ["https://schema.org/DesktopWebPlatform", "https://schema.org/MobileWebPlatform"]
DAYS = [f"https://schema.org/{d}" for d in
        ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")]


# ---------------------------------------------------------------- helpers

def url(path: str) -> str:
    return SITE + path


def ref(node_id: str) -> dict:
    return {"@id": node_id}


def clean(text: str) -> str:
    text = re.sub(r"\s+", " ", text or "").strip()
    return re.sub(r" ([.,;:!?)])", r"\1", text)  # get_text(" ") pads inline links


def text_of(el) -> str:
    return clean(el.get_text(" ")) if el is not None else ""


def slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower().replace("&", "and")).strip("-")


def px(value: int) -> dict:
    return {"@type": "QuantitativeValue", "value": value, "unitCode": "E37", "unitText": "px"}


def image_node(node_id: str, src: str, width: int, height: int, caption: str) -> dict:
    full = url(src)
    return {
        "@type": "ImageObject",
        "@id": node_id,
        "url": full,
        "contentUrl": full,
        "width": px(width),
        "height": px(height),
        "caption": caption,
    }


def parse_price(text: str) -> dict:
    """Turn the price printed on the menu into Offer price properties."""
    t = clean(text).replace(",", "")
    m = re.fullmatch(r"\$(\d+(?:\.\d+)?)\s*(?:–|-|to)\s*\$(\d+(?:\.\d+)?)", t)
    if m:
        return {"priceSpecification": {
            "@type": "PriceSpecification", "priceCurrency": "SGD",
            "minPrice": num(m.group(1)), "maxPrice": num(m.group(2))}}
    m = re.fullmatch(r"\$(\d+(?:\.\d+)?)\+", t)
    if m:
        return {"priceSpecification": {
            "@type": "PriceSpecification", "priceCurrency": "SGD", "minPrice": num(m.group(1))}}
    m = re.fullmatch(r"\$(\d+(?:\.\d+)?)", t)
    if m:
        return {"price": num(m.group(1))}
    raise ValueError(f"unrecognised menu price: {text!r}")


def num(s: str):
    f = float(s)
    return int(f) if f.is_integer() else f


def soup_of(name: str) -> BeautifulSoup:
    return BeautifulSoup((ROOT / name).read_text(encoding="utf-8"), "html.parser")


def meta(soup, attr: str, key: str) -> str:
    el = soup.find("meta", attrs={attr: key})
    return clean(el["content"]) if el and el.has_attr("content") else ""


# ---------------------------------------------------------------- the menu

def read_menu() -> list[dict]:
    """Read the service menu as printed on /services."""
    soup = soup_of("services.html")
    groups = []
    for sec in soup.select("#services-content .service-group"):
        title = sec.select_one(".service-title [data-en]")
        items = []
        for row in sec.select(".service-item"):
            name_el = row.select_one(".service-name > span[data-en]")
            note_el = row.select_one(".service-note")
            items.append({
                "en": clean(name_el["data-en"]),
                "zh": clean(name_el.get("data-zh", "")),
                "note": clean(note_el["data-en"]) if note_el else "",
                "price": text_of(row.select_one(".service-price")),
            })
        groups.append({
            "id": sec["id"],
            "en": clean(title["data-en"]),
            "zh": clean(title.get("data-zh", "")),
            "items": items,
        })
    if not groups:
        raise SystemExit("no menu groups found in services.html")
    return groups


def service_id(name: str) -> str:
    return url(f"/services#{slug(name)}")


def offer_for(item: dict, group: dict) -> dict:
    service = {
        "@type": "Service",
        "@id": service_id(item["en"]),
        "name": item["en"],
        "serviceType": group["en"],
        "provider": ref(SALON),
    }
    if item["zh"] and item["zh"] != item["en"]:
        service["alternateName"] = item["zh"]
    if item["note"]:
        service["description"] = item["note"]
    offer = {
        "@type": "Offer",
        "name": item["en"],
        "url": url(f"/services#{group['id']}"),
        "priceCurrency": "SGD",
        **parse_price(item["price"]),
        "itemOffered": service,
        "offeredBy": ref(SALON),
    }
    return offer


def catalog_node(menu: list[dict]) -> dict:
    return {
        "@type": "OfferCatalog",
        "@id": CATALOG,
        "name": "Kuts & Kurls services and prices",
        "description": "Published menu prices in Singapore dollars. A range is confirmed "
                       "after a consultation, before the service starts.",
        "url": url("/services"),
        "numberOfItems": len(menu),
        "itemListElement": [
            {
                "@type": "OfferCatalog",
                "@id": url(f"/services#{g['id']}"),
                "name": g["en"],
                **({"alternateName": g["zh"]} if g["zh"] else {}),
                "url": url(f"/services#{g['id']}"),
                "numberOfItems": len(g["items"]),
                "itemListElement": [offer_for(i, g) for i in g["items"]],
            }
            for g in menu
        ],
    }


def catalog_stub(menu: list[dict]) -> dict:
    """What pages without the menu say about it: where it is and how big it is."""
    return {
        "@type": "OfferCatalog",
        "@id": CATALOG,
        "name": "Kuts & Kurls services and prices",
        "url": url("/services"),
        "numberOfItems": len(menu),
    }


def find_item(menu: list[dict], name: str) -> tuple[dict, dict]:
    for g in menu:
        for i in g["items"]:
            if i["en"].lower() == name.lower():
                return i, g
    raise SystemExit(f"menu has no item called {name!r}")


def service_with_offer(menu: list[dict], name: str) -> dict:
    """A Service node, with its menu price, for pages that discuss one service."""
    item, group = find_item(menu, name)
    offer = offer_for(item, group)
    service = offer.pop("itemOffered")
    offer.pop("name")
    service["offers"] = offer
    service["url"] = url(f"/services#{group['id']}")
    return service


# ---------------------------------------------------------------- shared nodes

IMAGES = {
    "interior": ("/public/storepictures/2.webp", 1360, 1020),
    "mall": ("/public/storepictures/3.webp", 1360, 1020),
    "shopfront": ("/public/storepictures/1.jpeg", 213, 160),
}


def place_images(home) -> list[dict]:
    """Salon photos with the captions the homepage media section gives them."""
    nodes = []
    for key, (src, w, h) in IMAGES.items():
        img = home.select_one(f'#media img[src="{src}"]')
        caption = clean(img["alt"]) if img else ""
        nodes.append(image_node(url(f"/#image-{key}"), src, w, h, caption))
    return nodes


def website_node() -> dict:
    return {
        "@type": "WebSite",
        "@id": WEBSITE,
        "url": url("/"),
        "name": "Kuts & Kurls",
        "alternateName": "Kuts and Kurls",
        "description": "Hair, nail and beauty salon at Roxy Square II, Singapore, with "
                       "published menu prices in Singapore dollars.",
        "inLanguage": ["en", "zh-Hans"],
        "publisher": ref(SALON),
    }


def price_range(menu: list[dict]) -> str:
    prices = []
    for g in menu:
        for i in g["items"]:
            p = parse_price(i["price"])
            spec = p.get("priceSpecification", {})
            prices += [v for v in (p.get("price"), spec.get("minPrice"), spec.get("maxPrice"))
                       if v is not None]
    return f"SGD {min(prices)}–{max(prices)}"


def salon_node(home, menu: list[dict], images: list[dict]) -> dict:
    contact = home.select_one("#contact")
    hours_text = text_of(contact.select_one(".contact-hours")) if contact else ""
    return {
        "@type": ["HairSalon", "NailSalon", "BeautySalon"],
        "@id": SALON,
        "name": "Kuts & Kurls",
        "alternateName": "Kuts and Kurls",
        "url": url("/"),
        "description": "Hair, nail and beauty salon at Roxy Square II, Singapore: haircuts, "
                       "colour, perms, rebonding, hair treatments, manicures, pedicures, "
                       "eyelash extensions, brows, waxing and IPL. Menu prices are published "
                       "in Singapore dollars and confirmed again before every service.",
        "logo": ref(LOGO),
        "image": [ref(i["@id"]) for i in images],
        "telephone": "+6569097503",
        "address": {
            "@type": "PostalAddress",
            "streetAddress": "50 East Coast Road, #01-135, Roxy Square II",
            "addressLocality": "Singapore",
            "postalCode": "428769",
            "addressCountry": "SG",
        },
        "geo": {"@type": "GeoCoordinates", "latitude": 1.3039, "longitude": 103.9045},
        "hasMap": "https://www.google.com/maps/search/?api=1&query=50+East+Coast+Road+"
                  "01-135+Roxy+Square+II+Singapore+428769",
        "containedInPlace": {
            "@type": "ShoppingCenter",
            "name": "Roxy Square II",
            "address": {
                "@type": "PostalAddress",
                "streetAddress": "50 East Coast Road",
                "addressLocality": "Singapore",
                "postalCode": "428769",
                "addressCountry": "SG",
            },
        },
        "openingHoursSpecification": [{
            "@type": "OpeningHoursSpecification",
            "dayOfWeek": DAYS,
            "opens": "09:30",
            "closes": "20:30",
            **({"description": hours_text} if hours_text else {}),
        }],
        "areaServed": {"@type": "City", "name": "Singapore"},
        "priceRange": price_range(menu),
        "currenciesAccepted": "SGD",
        "paymentAccepted": "Cash, PayNow, NETS, Credit Card",
        "knowsLanguage": ["en", "zh", "vi"],
        "knowsAbout": [
            "Haircuts", "Hair colouring", "Hair highlights", "Perming", "Digital perm",
            "Soft rebonding", "Keratin hair treatment", "Scalp treatment", "Manicure",
            "Pedicure", "Gel polish", "Nail art", "Eyelash extensions", "Eyebrow tattoo",
            "Waxing", "IPL hair removal",
        ],
        "amenityFeature": [
            {"@type": "LocationFeatureSpecification", "name": "Walk-ins accepted when available", "value": True},
            {"@type": "LocationFeatureSpecification", "name": "Appointments by WhatsApp, phone or online", "value": True},
        ],
        "contactPoint": [
            {
                "@type": "ContactPoint",
                "contactType": "customer service",
                "telephone": "+6569097503",
                "areaServed": "SG",
                "availableLanguage": ["English", "Chinese", "Vietnamese"],
                "hoursAvailable": {
                    "@type": "OpeningHoursSpecification",
                    "dayOfWeek": DAYS, "opens": "09:30", "closes": "20:30",
                },
            },
            {
                "@type": "ContactPoint",
                "contactType": "reservations",
                "telephone": "+6596363537",
                "url": "https://wa.me/6596363537",
                "areaServed": "SG",
                "availableLanguage": ["English", "Chinese", "Vietnamese"],
            },
        ],
        "potentialAction": [
            {
                "@type": "ReserveAction",
                "name": "Book by WhatsApp",
                "target": {"@type": "EntryPoint", "urlTemplate": "https://wa.me/6596363537",
                           "actionPlatform": WEB_PLATFORMS},
            },
            {
                "@type": "ReserveAction",
                "name": "Book online",
                "target": {"@type": "EntryPoint", "urlTemplate": "https://kutsnkurls.setmore.com",
                           "actionPlatform": WEB_PLATFORMS},
            },
        ],
        "hasOfferCatalog": ref(CATALOG),
    }


def logo_node() -> dict:
    node = image_node(LOGO, "/public/storepictures/banner-nav.webp", 640, 116, "Kuts & Kurls logo")
    return node


def breadcrumb(soup, path: str) -> dict:
    crumbs = soup.select("nav.breadcrumbs li")
    items = []
    for pos, li in enumerate(crumbs, 1):
        a = li.find("a")
        href = a["href"] if a else path
        items.append({
            "@type": "ListItem",
            "position": pos,
            "name": text_of(li),
            "item": url(href if href.startswith("/") else "/" + href),
        })
    if not items:
        raise SystemExit(f"{path}: no visible breadcrumbs")
    return {"@type": "BreadcrumbList", "@id": url(path + "#breadcrumb"), "itemListElement": items}


def page_node(soup, path: str, kind: str, *, title_id: str, lead_id: str,
              languages, extra: dict | None = None) -> dict:
    title = soup.find("title")
    node = {
        "@type": kind,
        "@id": url(path + "#webpage") if path != "/" else url("/#webpage"),
        "url": url(path),
        "name": text_of(title),
        "description": meta(soup, "name", "description"),
        "isPartOf": ref(WEBSITE),
        "about": ref(SALON),
        "inLanguage": languages,
        "primaryImageOfPage": ref(url("/#image-interior")),
        "dateModified": MODIFIED,
        "speakable": {"@type": "SpeakableSpecification",
                      "cssSelector": [f"#{title_id}", f"#{lead_id}"]},
    }
    for sel in (title_id, lead_id):
        if soup.find(id=sel) is None:
            raise SystemExit(f"{path}: speakable target #{sel} is missing")
    if path != "/":
        node["breadcrumb"] = ref(url(path + "#breadcrumb"))
    if extra:
        node.update(extra)
    return node


def base_graph(home, menu, *, full_catalog: bool) -> list[dict]:
    images = place_images(home)
    return [
        website_node(),
        salon_node(home, menu, images),
        logo_node(),
        *images,
        catalog_node(menu) if full_catalog else catalog_stub(menu),
    ]


# ---------------------------------------------------------------- pages

def build_home(soup, home, menu) -> list[dict]:
    gallery = []
    for pos, img in enumerate(soup.select("#gallery-grid img"), 1):
        src = img["src"]
        gallery.append({
            "@type": "ImageObject",
            "@id": url(f"/#gallery-{pos}"),
            "url": url(src),
            "contentUrl": url(src),
            "width": px(int(img["width"])),
            "height": px(int(img["height"])),
            "caption": clean(img["alt"]),
        })
    links = []
    for a in soup.select("main a[href^='/']"):
        href = a["href"].split("#")[0]
        if href and href != "/" and url(href) not in links:
            links.append(url(href))
    page = page_node(
        soup, "/", "WebPage", title_id="intro-title", lead_id="intro-text",
        languages=["en", "zh-Hans"],
        extra={
            "mainEntity": ref(SALON),
            "image": [ref(url("/#image-interior")), ref(url("/#image-mall")),
                      ref(url("/#image-shopfront"))] + [ref(g["@id"]) for g in gallery],
            "significantLink": links,
            "hasPart": [chapter_part(soup, sid) for sid in
                        ("ch-consult", "ch-kuts", "ch-colour", "ch-kurls", "ch-care", "ch-beauty")],
        },
    )
    return base_graph(home, menu, full_catalog=True) + [page] + gallery


def chapter_part(soup, sid: str) -> dict:
    sec = soup.find(id=sid)
    if sec is None:
        raise SystemExit(f"homepage chapter #{sid} is missing")
    h = sec.find(id=f"{sid}-title") or sec.find(["h2", "h3"])
    lead = sec.select_one(".chapter-text")
    return {
        "@type": "WebPageElement",
        "@id": url(f"/#{sid}"),
        "url": url(f"/#{sid}"),
        "name": text_of(h),
        "description": text_of(lead),
    }


def build_services(soup, home, menu) -> list[dict]:
    page = page_node(soup, "/services", "WebPage", title_id="services-title",
                     lead_id="services-lead", languages=["en", "zh-Hans"],
                     extra={"mainEntity": ref(CATALOG)})
    return base_graph(home, menu, full_catalog=True) + [page, breadcrumb(soup, "/services")]


def build_about(soup, home, menu) -> list[dict]:
    parts = []
    for sec in soup.select("main section[id]"):
        h2 = sec.find("h2")
        if h2:
            parts.append({"@type": "WebPageElement", "@id": url(f"/about#{sec['id']}"),
                          "url": url(f"/about#{sec['id']}"), "name": text_of(h2)})
    page = page_node(soup, "/about", "AboutPage", title_id="about-title", lead_id="about-lead",
                     languages=["en", "zh-Hans"],
                     extra={"mainEntity": ref(SALON), "hasPart": parts})
    return base_graph(home, menu, full_catalog=False) + [page, breadcrumb(soup, "/about")]


def build_faq(soup, home, menu) -> list[dict]:
    questions = []
    for item in soup.select(".acc-item"):
        q = item.select_one(".acc-q")
        panel = item.select_one(".acc-panel")
        button = item.select_one(".acc-toggle")
        answer_paras = [text_of(p) for p in panel.find_all(["p", "li"])] or [text_of(panel)]
        questions.append({
            "@type": "Question",
            "@id": url(f"/faq#{button['id']}"),
            "name": text_of(q),
            "acceptedAnswer": {"@type": "Answer", "text": " ".join(a for a in answer_paras if a)},
        })
    if not questions:
        raise SystemExit("faq.html: no questions found")
    page = page_node(soup, "/faq", "FAQPage", title_id="faq-title", lead_id="faq-lead",
                     languages=["en", "zh-Hans"], extra={"mainEntity": questions})
    return base_graph(home, menu, full_catalog=False) + [page, breadcrumb(soup, "/faq")]


def build_standards(soup, home, menu) -> list[dict]:
    topics = []
    for pos, sec in enumerate(soup.select("main section[id]"), 1):
        h2 = sec.find("h2")
        if not h2:
            continue
        topics.append({"@type": "ListItem", "position": len(topics) + 1,
                       "name": text_of(h2), "url": url(f"/service-categories#{sec['id']}")})
    topic_list = {
        "@type": "ItemList",
        "@id": url("/service-categories#topics"),
        "name": text_of(soup.find(id="standards-title")),
        "numberOfItems": len(topics),
        "itemListElement": topics,
    }
    page = page_node(soup, "/service-categories", "WebPage", title_id="standards-title",
                     lead_id="standards-lead", languages=["en", "zh-Hans"],
                     extra={"mainEntity": ref(topic_list["@id"])})
    return base_graph(home, menu, full_catalog=False) + [
        page, breadcrumb(soup, "/service-categories"), topic_list]


GUIDES = {
    "/keratin-or-repair": {
        "about": ["Repair Hair Treatment", "Keratin Hair Treatment"],
        "mentions": ["Migration Hair Treatment", "Nano Hair Treatment", "Scalp Treatment",
                     "Soft Rebonding", "Digital Perm"],
    },
    "/rebonding-vs-digital-perm": {
        "about": ["Soft Rebonding", "Digital Perm"],
        "mentions": ["Steambond", "Cool Perm", "Korean Nano Perm", "Keratin Hair Treatment",
                     "Repair Hair Treatment"],
    },
}


def build_guide(soup, home, menu, path: str) -> list[dict]:
    cfg = GUIDES[path]
    article_el = soup.find(id="article")
    published = soup.select_one(".article-meta time")["datetime"]
    modified = meta(soup, "property", "article:modified_time") or MODIFIED
    body = article_el.select(".prose p:not(.scene-note):not(.section-index), .prose li, #guide-lead")
    words = sum(len(text_of(p).split()) for p in body)
    about = [service_with_offer(menu, n) for n in cfg["about"]]
    mentions = [service_with_offer(menu, n) for n in cfg["mentions"] if n not in cfg["about"]]
    page_id = url(path + "#webpage")
    article = {
        "@type": "BlogPosting",
        "@id": url(path + "#article"),
        "headline": text_of(soup.find(id="guide-title")),
        "description": meta(soup, "name", "description"),
        "url": url(path),
        "mainEntityOfPage": ref(page_id),
        "isPartOf": ref(WEBSITE),
        "image": ref(url("/#image-interior")),
        "datePublished": published,
        "dateModified": modified,
        "author": ref(SALON),
        "publisher": ref(SALON),
        "inLanguage": "en",
        "articleSection": meta(soup, "property", "article:section") or "Hair guide",
        "wordCount": words,
        "about": about,
        "mentions": mentions,
        "isAccessibleForFree": True,
    }
    page = page_node(soup, path, "WebPage", title_id="guide-title", lead_id="guide-lead",
                     languages="en", extra={"mainEntity": ref(article["@id"]),
                                            "datePublished": published,
                                            "dateModified": modified})
    page["about"] = [ref(s["@id"]) for s in about]
    return base_graph(home, menu, full_catalog=False) + [page, breadcrumb(soup, path), article]


BUILDERS = {
    "index.html": build_home,
    "services.html": build_services,
    "about.html": build_about,
    "faq.html": build_faq,
    "service-categories.html": build_standards,
}


def graph_for(name: str, home, menu) -> dict:
    soup = soup_of(name)
    path = PAGES[name]
    if name in BUILDERS:
        nodes = BUILDERS[name](soup, home, menu)
    else:
        nodes = build_guide(soup, home, menu, path)
    return {"@context": "https://schema.org", "@graph": nodes}


def serialise(data: dict) -> str:
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    # keep the block safe inside a <script> element
    return text.replace("</", "<\\/")


def write_all() -> None:
    home = soup_of("index.html")
    menu = read_menu()
    for name in PAGES:
        data = graph_for(name, home, menu)
        page = ROOT / name
        html = page.read_text(encoding="utf-8")
        if not BLOCK_RE.search(html):
            raise SystemExit(f"{name}: no structured-data placeholder")
        html = BLOCK_RE.sub(lambda m: m.group(1) + serialise(data) + m.group(3), html, count=1)
        page.write_text(html, encoding="utf-8")
        print(f"wrote {name}: {len(data['@graph'])} top-level nodes")


# ---------------------------------------------------------------- validation

class Vocab:
    def __init__(self, path: Path):
        data = json.loads(path.read_text(encoding="utf-8"))
        self.parents: dict[str, set[str]] = {}
        self.domains: dict[str, set[str]] = {}
        self.ranges: dict[str, set[str]] = {}
        self.types: set[str] = set()
        self.props: set[str] = set()
        self.superseded: dict[str, str] = {}
        self.member_of: dict[str, set[str]] = {}

        def names(v):
            if v is None:
                return set()
            v = v if isinstance(v, list) else [v]
            return {x["@id"][7:] for x in v
                    if isinstance(x, dict) and x.get("@id", "").startswith("schema:")}

        for n in data["@graph"]:
            if not n.get("@id", "").startswith("schema:"):
                continue  # equivalence nodes from other vocabularies
            nid = n["@id"][7:]
            t = n.get("@type")
            ts = t if isinstance(t, list) else [t]
            if "rdf:Property" in ts:
                self.props.add(nid)
                self.domains[nid] = names(n.get("schema:domainIncludes"))
                self.ranges[nid] = names(n.get("schema:rangeIncludes"))
            if "rdfs:Class" in ts:
                self.types.add(nid)
                self.parents[nid] = names(n.get("rdfs:subClassOf"))
            enum = {t.split(":", 1)[1] for t in ts if isinstance(t, str) and t.startswith("schema:")}
            if enum:
                self.member_of[nid] = enum
            if n.get("schema:supersededBy"):
                self.superseded[nid] = ",".join(sorted(names(n["schema:supersededBy"])))

    def ancestors(self, t: str) -> set[str]:
        seen, todo = set(), [t]
        while todo:
            c = todo.pop()
            if c in seen:
                continue
            seen.add(c)
            todo.extend(self.parents.get(c, ()))
        return seen


def check_all(vocab_path: Path | None) -> int:
    vocab = Vocab(vocab_path) if vocab_path else None
    problems = 0
    for name, path in PAGES.items():
        html = (ROOT / name).read_text(encoding="utf-8")
        blocks = re.findall(r'<script type="application/ld\+json"[^>]*>(.*?)</script>', html, re.S)
        if len(blocks) != 1:
            print(f"{name}: expected one JSON-LD block, found {len(blocks)}")
            problems += 1
            continue
        try:
            data = json.loads(blocks[0])
        except json.JSONDecodeError as e:
            print(f"{name}: invalid JSON: {e}")
            problems += 1
            continue
        errs = check_graph(data, vocab, path)
        for e in errs:
            print(f"{name}: {e}")
        problems += len(errs)
        print(f"{name}: {'ok' if not errs else str(len(errs)) + ' problem(s)'}")
    return problems


def check_graph(data: dict, vocab: Vocab | None, path: str) -> list[str]:
    errs: list[str] = []
    if data.get("@context") != "https://schema.org":
        errs.append("@context must be https://schema.org")
    defined: dict[str, set[str]] = {}
    refs: list[tuple[str, str]] = []

    def types_of(node) -> list[str]:
        t = node.get("@type", [])
        return t if isinstance(t, list) else [t]

    def walk(node, where: str, expected: set[str] | None):
        if isinstance(node, list):
            for i, v in enumerate(node):
                walk(v, f"{where}[{i}]", expected)
            return
        if not isinstance(node, dict):
            return
        ts = types_of(node)
        nid = node.get("@id")
        if nid and ts:
            if nid in defined:
                errs.append(f"{where}: @id {nid} defined twice")
            defined[nid] = set(ts)
        elif nid and not ts:
            if len(node) == 1:
                refs.append((nid, where))
                if expected is not None:
                    refs_expect.append((nid, expected, where))
                return
            errs.append(f"{where}: node {nid} has properties but no @type")
        if vocab:
            for t in ts:
                if t not in vocab.types:
                    errs.append(f"{where}: unknown type {t}")
            if expected is not None and ts:
                anc = set().union(*(vocab.ancestors(t) for t in ts))
                if not anc & expected:
                    errs.append(f"{where}: {'/'.join(ts)} is not one of {sorted(expected)}")
        for k, v in node.items():
            if k.startswith("@"):
                continue
            sub = None
            if vocab:
                if k not in vocab.props:
                    errs.append(f"{where}: unknown property {k}")
                    continue
                if k in vocab.superseded:
                    errs.append(f"{where}: {k} is superseded by {vocab.superseded[k]}")
                anc = set().union(*(vocab.ancestors(t) for t in ts)) if ts else set()
                if ts and not (vocab.domains[k] & anc):
                    errs.append(f"{where}: {k} is not a property of {'/'.join(ts)}")
                sub = expand_range(vocab, vocab.ranges[k])
                check_literal(vocab, k, v, f"{where}.{k}", errs)
            walk(v, f"{where}.{k}", sub)

    refs_expect: list[tuple[str, set[str], str]] = []
    walk(data.get("@graph", data), "@graph", None)
    for nid, where in refs:
        if nid not in defined:
            errs.append(f"{where}: reference {nid} is not defined on this page")
    if vocab:
        for nid, expected, where in refs_expect:
            if nid in defined:
                anc = set().union(*(vocab.ancestors(t) for t in defined[nid]))
                if not anc & expected:
                    errs.append(f"{where}: {nid} ({'/'.join(defined[nid])}) is not one of {sorted(expected)}")
    canonical = SITE + path
    if not any(isinstance(n, dict) and n.get("url") == canonical and
               any(t.endswith("Page") for t in types_of(n)) for n in data.get("@graph", [])):
        errs.append(f"no WebPage node with url {canonical}")
    return errs


TEXTUAL = {"Text", "URL", "Date", "DateTime", "Time", "CssSelectorType", "XPathType",
           "PronounceableText"}


def expand_range(vocab: Vocab, rng: set[str]) -> set[str]:
    """Nested nodes are checked by walking up from their own types, so the range is used as is."""
    return set(rng)


def check_literal(vocab: Vocab, prop: str, value, where: str, errs: list[str]) -> None:
    """Check plain values against the property's range.

    Strings fit textual ranges. A string naming a schema.org enumeration member
    (https://schema.org/Monday) must be a member of an enumeration in the range.
    An absolute URL may stand for a Thing (schema.org lets a URL identify one).
    Numbers and booleans must meet a numeric or boolean range.
    """
    rng = vocab.ranges.get(prop, set())
    for v in value if isinstance(value, list) else [value]:
        if isinstance(v, dict):
            continue
        if isinstance(v, bool):
            ok = "Boolean" in rng
        elif isinstance(v, int):
            ok = bool(rng & {"Number", "Integer", "Float"})
        elif isinstance(v, float):
            ok = bool(rng & {"Number", "Float"})
        elif isinstance(v, str):
            m = re.fullmatch(r"https?://schema\.org/([A-Za-z]+)", v)
            if m and m.group(1) in vocab.member_of:
                anc = set().union(*(vocab.ancestors(t) for t in vocab.member_of[m.group(1)]))
                ok = bool(anc & rng) or bool(rng & {"URL"})
            elif m:
                ok = "URL" in rng  # a schema.org term that is not an enumeration member
            elif rng & TEXTUAL:
                ok = True
            else:
                ok = bool(re.match(r"https?://", v)) and bool(rng - TEXTUAL)
        else:
            ok = False
        if not ok:
            errs.append(f"{where}: value {v!r} does not fit range {sorted(rng)}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--check", action="store_true", help="validate after writing")
    ap.add_argument("--check-only", action="store_true", help="validate without writing")
    ap.add_argument("--vocab", type=Path, help="schema.org vocabulary (schemaorg-current-https.jsonld)")
    args = ap.parse_args()
    if not args.check_only:
        write_all()
    if args.check or args.check_only:
        problems = check_all(args.vocab)
        if problems:
            sys.exit(f"{problems} problem(s)")
        print("all JSON-LD valid" + ("" if args.vocab else " (structure only; pass --vocab to check types)"))


if __name__ == "__main__":
    main()
