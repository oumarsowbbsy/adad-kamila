import {isNativeApp, serverUrl} from './server';

/**
 * Documents juridiques publiés avec l'application web (src/assets/legal).
 * LEGAL_VERSION doit rester égale à la version acceptée à l'inscription (realm Keycloak : termsAccepted,
 * privacyRead, serviceTermsAccepted) : la changer ici et dans le realm quand un texte est mis à jour.
 */
export const LEGAL_VERSION = '2026-11-19';

export type LegalDocument = 'cgu' | 'confidentialite' | 'cgv';

export const LEGAL_DOCUMENTS: readonly {id: LegalDocument; title: string}[] = [
  {id: 'cgu', title: 'Conditions générales d’utilisation (CGU)'},
  {id: 'confidentialite', title: 'Politique de confidentialité'},
  {id: 'cgv', title: 'Conditions générales de vente (CGV)'},
];

/**
 * Le web est servi sous /mobile/ : une adresse relative suffit. L'application installée ouvre le navigateur
 * du système, qui ne connaît pas les fichiers embarqués : elle pointe donc vers la version publiée sur le serveur.
 */
export function legalUrl(id: LegalDocument, native = isNativeApp, server = serverUrl): string {
  const path = `assets/legal/${id}.html`;
  return native && server ? `${server}/mobile/${path}` : path;
}
