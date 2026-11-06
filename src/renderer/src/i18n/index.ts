import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import fr from './fr.json'

export const DEFAULT_LANGUAGE = 'fr'

// Le français est la langue par défaut et obligatoire. D'autres langues
// pourront être ajoutées en déposant un fichier de ressources ici.
void i18n.use(initReactI18next).init({
  resources: { fr: { translation: fr } },
  lng: DEFAULT_LANGUAGE,
  fallbackLng: DEFAULT_LANGUAGE,
  interpolation: { escapeValue: false }, // React échappe déjà
  returnNull: false
})

export default i18n
