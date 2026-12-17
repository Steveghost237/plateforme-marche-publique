import { Link } from 'react-router-dom'

const SECTIONS = [
  {
    titre: '1. Responsable du traitement',
    corps: `ComeBuy (Marché·CM) est une plateforme de marché public et de vente entre professionnels et particuliers, opérée au Cameroun.
Contact : comebuy237@gmail.com — https://comebuy.shop`,
  },
  {
    titre: '2. Données collectées',
    corps: `Nous collectons uniquement les données nécessaires au fonctionnement du service :

• Compte : nom, adresse e-mail, numéro de téléphone, mot de passe (chiffré).
• Commandes : produits commandés, montants, adresses de livraison, historique d'achats.
• Paiements : les paiements sont traités par nos prestataires (NotchPay pour MTN Mobile Money / Orange Money, Stripe pour les cartes bancaires, PayPal). Nous ne stockons jamais vos numéros de carte ni vos identifiants de portefeuille mobile sur nos serveurs.
• Localisation : uniquement si vous l'autorisez, pour calculer les frais de livraison et suivre la position du livreur.
• Appareil : données techniques minimales (type d'appareil, journal d'erreurs) pour la stabilité de l'application.`,
  },
  {
    titre: '3. Utilisation des données',
    corps: `Vos données servent à :
• créer et gérer votre compte ;
• traiter vos commandes, paiements et livraisons ;
• vous envoyer des notifications liées à vos commandes ;
• sécuriser la plateforme (détection de fraude et d'abus) ;
• améliorer nos services et le catalogue.

Nous ne vendons pas vos données personnelles à des tiers.`,
  },
  {
    titre: '4. Partage des données',
    corps: `Vos données sont partagées uniquement avec :
• les vendeurs (nom, téléphone, adresse de livraison nécessaires à la commande) ;
• les livreurs assignés à vos commandes ;
• les prestataires de paiement (NotchPay, Stripe, PayPal) dans la stricte mesure nécessaire au paiement ;
• notre hébergeur applicatif (Render) qui stocke les données de manière sécurisée.

Aucune publicité ciblée, aucun revente de données.`,
  },
  {
    titre: '5. Sécurité',
    corps: `Connexions chiffrées (HTTPS/TLS), mots de passe hachés, accès restreint aux serveurs, journalisation des accès administrateurs et surveillance automatisée des tentatives d'intrusion.`,
  },
  {
    titre: '6. Conservation',
    corps: `Les données de compte sont conservées tant que le compte est actif. Vous pouvez demander la suppression de votre compte et de vos données à tout moment via comebuy237@gmail.com ou depuis la page Aide de l'application.`,
  },
  {
    titre: '7. Vos droits',
    corps: `Vous pouvez demander : l'accès à vos données, leur rectification, leur suppression, ou la limitation de leur traitement, en écrivant à comebuy237@gmail.com. Nous répondons sous 30 jours.`,
  },
  {
    titre: '8. Enfants',
    corps: `L'application n'est pas destinée aux enfants de moins de 13 ans et ne collecte pas sciemment leurs données.`,
  },
  {
    titre: '9. Modifications',
    corps: `Cette politique peut être mise à jour ; la date de dernière révision figure ci-dessous. En cas de changement majeur, vous serez informé dans l'application.

Dernière mise à jour : 17 décembre 2026`,
  },
]

export default function PolitiqueConfidentialite() {
  return (
    <div className="min-h-screen bg-[#F5EFE6] py-10 px-4">
      <div className="max-w-3xl mx-auto bg-white rounded-2xl shadow-sm p-6 sm:p-10">
        <h1 className="text-2xl sm:text-3xl font-bold text-[#1B4332] mb-2">Politique de confidentialité</h1>
        <p className="text-sm text-gray-500 mb-8">Application mobile et site web ComeBuy (comebuy.shop)</p>

        {SECTIONS.map(s => (
          <section key={s.titre} className="mb-7">
            <h2 className="text-lg font-semibold text-[#1B4332] mb-2">{s.titre}</h2>
            <p className="text-gray-700 leading-relaxed whitespace-pre-line text-[15px]">{s.corps}</p>
          </section>
        ))}

        <div className="mt-10 pt-6 border-t border-gray-100 text-sm text-gray-500">
          <Link to="/aide" className="text-[#1B4332] font-medium hover:underline">← Retour à l'aide</Link>
        </div>
      </div>
    </div>
  )
}
