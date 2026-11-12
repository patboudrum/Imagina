// Feuilles de style de l'application, chargées d'un bloc et dans un ordre fixe.
//
// Le code des sections est chargé à la demande (phase 12c), mais leurs styles non : plusieurs
// feuilles se recouvrent (mêmes classes, même spécificité) et c'est l'ordre qui décide laquelle
// l'emporte. Charger les feuilles au gré de la navigation rendrait l'apparence dépendante de
// l'ordre des clics (constaté : le focus « machine à écrire » était écrasé par l'éditeur). Les
// feuilles pèsent ~110 Ko : le gain d'un chargement différé serait négligeable. Cet ordre est celui
// qu'avait l'application avant le découpage ; ne pas le modifier sans vérifier les recouvrements.
import '@renderer/features/commands/command-palette.css'
import '@renderer/features/project/project.css'
import '@renderer/features/home/home.css'
import '@renderer/components/overlays.css'
import '@renderer/features/editor/editor.css'
import '@renderer/features/research/research.css'
import '@renderer/features/cartable/cartable.css'
import '@renderer/features/editor/grammar.css'
import '@renderer/features/focus/focus.css'
import '@renderer/features/world/world.css'
import '@renderer/features/import/import.css'
import '@renderer/features/search/search.css'
import '@renderer/features/export/export.css'
import '@renderer/features/settings/settings.css'
import '@renderer/features/stats/stats.css'
import '@renderer/features/workspace/workspace.css'
