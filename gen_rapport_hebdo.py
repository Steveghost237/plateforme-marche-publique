# -*- coding: utf-8 -*-
"""Génère le rapport hebdomadaire Word — ComeBuy."""
from docx import Document
from docx.shared import Pt, RGBColor, Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

BLEU = RGBColor(0x0D, 0x21, 0x37)
AMBRE = RGBColor(0xE8, 0x92, 0x0A)
GRIS = RGBColor(0x55, 0x55, 0x55)

doc = Document()

# Marges
for s in doc.sections:
    s.top_margin = Cm(2); s.bottom_margin = Cm(2)
    s.left_margin = Cm(2.2); s.right_margin = Cm(2.2)

# Style par défaut
st = doc.styles['Normal']
st.font.name = 'Calibri'; st.font.size = Pt(11)
st.paragraph_format.space_after = Pt(6)

def para(text, size=11, bold=False, color=None, align=None, space_after=6, italic=False):
    p = doc.add_paragraph()
    r = p.add_run(text)
    r.font.size = Pt(size); r.bold = bold; r.italic = italic
    if color: r.font.color.rgb = color
    if align is not None: p.alignment = align
    p.paragraph_format.space_after = Pt(space_after)
    return p

def h1(text):
    p = doc.add_paragraph()
    r = p.add_run(text)
    r.font.size = Pt(15); r.bold = True; r.font.color.rgb = BLEU
    p.paragraph_format.space_before = Pt(14); p.paragraph_format.space_after = Pt(6)
    # filet sous le titre
    pPr = p._p.get_or_add_pPr(); pbdr = OxmlElement('w:pBdr')
    b = OxmlElement('w:bottom'); b.set(qn('w:val'), 'single'); b.set(qn('w:sz'), '6')
    b.set(qn('w:space'), '2'); b.set(qn('w:color'), 'E8920A')
    pbdr.append(b); pPr.append(pbdr)
    return p

def h2(text):
    p = doc.add_paragraph()
    r = p.add_run(text)
    r.font.size = Pt(12.5); r.bold = True; r.font.color.rgb = AMBRE
    p.paragraph_format.space_before = Pt(10); p.paragraph_format.space_after = Pt(4)
    return p

def bullet(text, bold_prefix=None):
    p = doc.add_paragraph(style='List Bullet')
    if bold_prefix:
        r = p.add_run(bold_prefix); r.bold = True; r.font.color.rgb = BLEU
    p.add_run(text)
    p.paragraph_format.space_after = Pt(3)
    return p

def shade(cell, hexc):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement('w:shd'); shd.set(qn('w:val'), 'clear')
    shd.set(qn('w:fill'), hexc); tcPr.append(shd)

# ── PAGE DE TITRE ─────────────────────────────────────────────
para('', space_after=60)
para('COMEBUY — MARCHÉ·CM', 24, True, BLEU, WD_ALIGN_PARAGRAPH.CENTER, 4)
para('Rapport hebdomadaire de développement', 16, False, AMBRE, WD_ALIGN_PARAGRAPH.CENTER, 30)
para('Application de marché en ligne — Yaoundé & Douala', 12, False, GRIS, WD_ALIGN_PARAGRAPH.CENTER, 4)
para('Période couverte : 12 – 19 novembre 2026', 12, True, BLEU, WD_ALIGN_PARAGRAPH.CENTER, 4)
para('Branche de travail : anagu (GitHub)', 11, False, GRIS, WD_ALIGN_PARAGRAPH.CENTER, 30)
para('Document généré le 19 novembre 2026', 10, False, GRIS, WD_ALIGN_PARAGRAPH.CENTER, 0, True)
doc.add_page_break()

# ── 1. CONTEXTE ───────────────────────────────────────────────
h1('1. Contexte et objectifs')
para("Cette semaine a été consacrée à la mise en place de l'environnement de développement local "
     "et à la productionisation fonctionnelle de la plateforme ComeBuy : clonage du dépôt sur la "
     "branche anagu, exécution locale (backend FastAPI + frontend React/Vite + base SQLite), puis "
     "corrections et fonctionnalités en continu sur l'ensemble du parcours client — catalogue, "
     "menus composables, panier, paiement, fidélité, livraison — ainsi que sur les interfaces "
     "administrateur, agent commercial et livreur.")

# ── 2. RÉSUMÉ ─────────────────────────────────────────────────
h1('2. Résumé exécutif')
bullet('Tunnel de commande sécurisé de bout en bout : commandes « prix au marché », '
       'reprise de paiement, nouvelle commande à chaque checkout.', 'Commandes & paiement — ')
bullet('Les récompenses deviennent de vrais coupons applicables au checkout '
       '(livraison offerte, −15 %, produit offert).', 'Fidélité réellement utilisable — ')
bullet('Prix calculés automatiquement depuis les ingrédients dans les 3 formulaires '
       '(suggestion, approbation, création admin).', 'Menus à prix automatique — ')
bullet('Photo + menu + ingrédients côté client, édition complète avant publication côté admin.',
       'Suggestions produits enrichies — ')
bullet('Avatar partout (header, profils, listes admin, témoignages) et formats '
       'téléphone acceptés (JFIF, AVIF, BMP).', 'Photos de profil & uploads — ')
bullet('Paiement Mobile Money réel via NotchPay (fallback hébergé), Stripe et PayPal '
       'en mode test fonctionnels.', 'Paiements — ')

# ── 3. TRAVAUX RÉALISÉS ───────────────────────────────────────
h1('3. Travaux réalisés')

h2('3.1 Commandes et paiement')
bullet('Commande contenant un article sans prix (« Ma Liste ») : statut prix_a_confirmer, '
       'aucun paiement exigé avant fixation des prix par l\'agent — ni produit ni livraison facturés.')
bullet('Après confirmation des prix, le client voit un bouton « Payer » et un tunnel de reprise '
       'complet dans « Mes commandes ».')
bullet('Chaque checkout crée une nouvelle commande — jamais d\'écrasement d\'une commande en attente.')
bullet('Mobile Money via NotchPay : push USSD quand le compte le permet, sinon redirection vers '
       'la page hébergée ; URL de retour corrigée vers la page succès du frontend (le polling '
       'marque la commande payée).')
bullet('Stripe (carte) et PayPal vérifiés en mode test/sandbox ; « payer à la livraison » opérationnel.')
bullet('Page « Mes commandes » : recherche par numéro, filtres par statut, pagination '
       '« Charger plus », confirmation silencieuse des paiements MoMo finalisés hors de l\'app.')

h2('3.2 Fidélité — récompenses réellement utilisables')
bullet('Nouveau modèle FideliteAvantage : chaque échange de points crée un coupon '
       '(statut active/utilisée/expirée, validité 30 jours, notification).')
bullet('Application côté serveur au checkout : livraison offerte (plafond 1 000 F contourné), '
       '−15 % ou produit offert (−500 F) via reduction_points ; sélecteur de coupon dans le panier.')
bullet('Coupon restauré si la commande est annulée ; non consommé sur les paniers à prix provisoires.')
bullet('+100 points à l\'approbation d\'une suggestion, avec création du compte fidélité '
       'si inexistant (plus de crédit silencieusement perdu).')

h2('3.3 Menus et prix calculés')
bullet('Prix de base = Σ prix par défaut des ingrédients ; prix max = Σ prix max — calculés '
       'automatiquement dans les formulaires de suggestion, d\'approbation et de création AdminPrix.')
bullet('Correction _sync_prix_menu : requête directe (la collection SQLAlchemy périmée renvoyait 0 F).')
bullet('Curseurs d\'ingrédients débloqués : pas de glissement adapté à l\'unité (portion, unité, g, cl, kg).')
bullet('Le prix d\'en-tête de la fiche menu suit les curseurs en direct (« défaut X F » affiché).')
bullet('La fourchette « jusqu\'à X F » n\'apparaît plus que sur les menus — plafond interne '
       'masqué sur les produits simples.')

h2('3.4 Suggestions de produits')
bullet('Formulaire client : nom, description, section, photo uploadée, bascule « menu », '
       'éditeur d\'ingrédients complet (quantités et prix min/défaut/max, obligatoire).')
bullet('Modale d\'approbation admin : édition du nom, de la description, de la photo, de l\'état '
       'menu et des ingrédients avant publication.')
bullet('Les menus approuvés sont correctement marqués est_menu et exposent le bouton '
       '« Gérer les ingrédients » dans Gestion des Prix.')

h2('3.5 Photos de profil et uploads')
bullet('Composants réutilisables Avatar / AvatarUpload ; avatar affiché dans le header, '
       'les profils client et livreur, les listes admin, le monitoring, l\'assignation '
       'livreur et les témoignages.')
bullet('Formats de téléphone acceptés (JFIF, PJPEG, AVIF, BMP) sur tous les endpoints '
       '(avatar, suggestion, produit) ; HEIC rejeté avec message explicite.')
bullet('Helper apiErr : les erreurs de validation FastAPI ne plantent plus l\'affichage '
       '(tableaux d\'objets non rendables par React).')

h2('3.6 Livraison')
bullet('Frais dynamiques distance + poids multi-marchés (départ = point d\'achat le plus proche).')
bullet('Détail de la facturation livraison masqué lorsque les frais ≤ 1 000 F.')
bullet('Listes de favoris : les produits personnalisés « Ma Liste » conservent leur identité '
       'à l\'enregistrement et à la restauration.')

# ── 4. COMMITS ────────────────────────────────────────────────
h1('4. Commits de la période (branche anagu)')
commits = [
    ("12/11", "9f14380", "Parcours livraison complet, fidélité dynamique, OTP par email, catalogue enrichi"),
    ("16/11", "8dd876e", "Administration catalogue complète, tarification cohérente, livraison multi-marchés"),
    ("16/11", "eed2a56", "Seed : reproduction complète de l'état validé au démarrage"),
    ("16/11", "28b1f85", "Panier persisté en base, workflow « prix au marché », tunnel de paiement reprenable"),
    ("16/11", "5f3c4ca", "Récompenses fidélité réelles, suggestions avec photos, menus à prix calculés"),
    ("16/11", "75641c4", "Fallback MoMo vers page NotchPay hébergée, avatar des témoignages"),
    ("16/11", "00caa1b", "Retour NotchPay vers la page succès frontend au lieu du webhook API"),
    ("16/11", "c99449a", "Recherche, filtres et pagination sur Mes commandes, confirmation MoMo"),
    ("17/11", "b9dc096", "Fourchette de prix affichée uniquement sur les menus"),
]
t = doc.add_table(rows=1, cols=3)
t.style = 'Table Grid'; t.alignment = WD_TABLE_ALIGNMENT.CENTER
hdr = t.rows[0].cells
for i, txt in enumerate(['Date', 'Commit', 'Objet']):
    hdr[i].paragraphs[0].add_run(txt).bold = True
    shade(hdr[i], '0D2137')
    hdr[i].paragraphs[0].runs[0].font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
for d, h, m in commits:
    c = t.add_row().cells
    c[0].text = d; c[1].text = h; c[2].text = m
    for cell in c:
        for p in cell.paragraphs:
            for r in p.runs: r.font.size = Pt(9.5)
t.columns[0].width = Cm(2); t.columns[1].width = Cm(2.5); t.columns[2].width = Cm(12)

# ── 5. ÉTAT ET RECOMMANDATIONS ────────────────────────────────
h1('5. État actuel et recommandations')
h2('État')
bullet('Application pleinement fonctionnelle en local : catalogue, menus composables, '
       'panier persistant, paiement multi-canal, fidélité, livraison, admin/agent/livreur.')
bullet('Tous les développements sont versionnés et poussés sur la branche anagu.')
h2('Recommandations')
bullet('Passer NotchPay ou Campay en clés de production pour recevoir de vraies '
       'notifications Mobile Money sur les téléphones des clients.')
bullet('Configurer FRONTEND_URL en production pour les retours de paiement.')
bullet('Exécuter migrate_avantages.py sur l\'environnement cible (table fidelite_avantages).')
bullet('Envisager un nettoyage des artefacts de test (produits « test », commandes annulées).')

doc.save('Rapport_hebdomadaire_ComeBuy_12-19_nov_2026.docx')
print('OK')
