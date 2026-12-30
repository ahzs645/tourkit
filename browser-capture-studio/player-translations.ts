import { matchLanguage } from "../core/translation";

/** The player's own words, so a new language starts with its buttons already done. */
const STARTERS: Record<string, Record<string, string>> = {
  fr: {
    Video: "Vidéo", Play: "Lire", Position: "Position", Captions: "Sous-titres", Mute: "Couper le son", "Skip to the step": "Passer à l’étape", "Watch the clip again": "Revoir l’extrait", "This browser cannot play the video. Skip to the step to go on.": "Ce navigateur ne peut pas lire la vidéo. Passez à l’étape pour continuer.",
    Practice: "Exercice", Watch: "Démonstration", "{current} of {total}": "{current} sur {total}", Back: "Retour", Next: "Suivant", Finish: "Terminer", Pause: "Pause", Retry: "Réessayer",
    "Read at your pace — this continues automatically, or select Next when you are ready.": "Lisez à votre rythme : la suite s’affiche automatiquement, ou sélectionnez Suivant.",
    "Time to read": "Temps de lecture", "Nice work — you did it!": "Bravo, c’est réussi !", "Practice again": "Recommencer", "Choose an answer on the page.": "Choisissez une réponse sur la page.",
    "Show me": "Me montrer", "{correct} of {total} right on the first try": "{correct} sur {total} réussies du premier coup", Reset: "Réinitialiser", Language: "Langue", "tutorial step {current}": "étape {current} du tutoriel",
    "Not quite. Try again.": "Pas tout à fait. Réessayez.", "That control is unavailable on this step. Use the highlighted control or Next.": "Cet élément n’est pas disponible à cette étape. Utilisez l’élément en surbrillance ou Suivant.",
    "That answer does not match this step. Try again.": "Cette réponse ne correspond pas à l’étape. Réessayez.", "Check your answer and try again.": "Vérifiez votre réponse et réessayez.",
    "View recorded screenshot": "Voir la capture d’écran", "Recorded appearance. This image may show the result after the action.": "Apparence enregistrée. L’image peut montrer le résultat après l’action.",
    "Tourkit · Interactive tutorial": "Tourkit · Tutoriel interactif", "Captured interface · Interactions follow the recorded workflow": "Interface enregistrée · Les interactions suivent le parcours enregistré",
    "Practice files": "Fichiers d’exercice", "Download {name}": "Télécharger {name}",
    "Save my results": "Enregistrer mes résultats", "The file holds your answers and the steps you took. Your name and what you typed are not in it.": "Le fichier contient vos réponses et les étapes suivies. Il ne contient ni votre nom ni ce que vous avez saisi.",
  },
  es: {
    Video: "Vídeo", Play: "Reproducir", Position: "Posición", Captions: "Subtítulos", Mute: "Silenciar", "Skip to the step": "Ir al paso", "Watch the clip again": "Ver el clip otra vez", "This browser cannot play the video. Skip to the step to go on.": "Este navegador no puede reproducir el vídeo. Vaya al paso para continuar.",
    Practice: "Práctica", Watch: "Demostración", "{current} of {total}": "{current} de {total}", Back: "Atrás", Next: "Siguiente", Finish: "Finalizar", Pause: "Pausar", Retry: "Reintentar",
    "Read at your pace — this continues automatically, or select Next when you are ready.": "Lea a su ritmo: continúa automáticamente, o seleccione Siguiente cuando quiera.",
    "Time to read": "Tiempo de lectura", "Nice work — you did it!": "¡Bien hecho, lo ha conseguido!", "Practice again": "Practicar de nuevo", "Choose an answer on the page.": "Elija una respuesta en la página.",
    "Show me": "Mostrar", "{correct} of {total} right on the first try": "{correct} de {total} correctas al primer intento", Reset: "Reiniciar", Language: "Idioma", "tutorial step {current}": "paso {current} del tutorial",
    "Not quite. Try again.": "No es correcto. Inténtelo de nuevo.", "That control is unavailable on this step. Use the highlighted control or Next.": "Ese elemento no está disponible en este paso. Use el elemento resaltado o Siguiente.",
    "That answer does not match this step. Try again.": "Esa respuesta no corresponde a este paso. Inténtelo de nuevo.", "Check your answer and try again.": "Revise su respuesta e inténtelo de nuevo.",
    "View recorded screenshot": "Ver la captura de pantalla", "Recorded appearance. This image may show the result after the action.": "Aspecto grabado. La imagen puede mostrar el resultado tras la acción.",
    "Tourkit · Interactive tutorial": "Tourkit · Tutorial interactivo", "Captured interface · Interactions follow the recorded workflow": "Interfaz grabada · Las interacciones siguen el recorrido grabado",
    "Practice files": "Archivos de práctica", "Download {name}": "Descargar {name}",
    "Save my results": "Guardar mis resultados", "The file holds your answers and the steps you took. Your name and what you typed are not in it.": "El archivo contiene sus respuestas y los pasos que siguió. No incluye su nombre ni lo que escribió.",
  },
  de: {
    Video: "Video", Play: "Abspielen", Position: "Position", Captions: "Untertitel", Mute: "Ton aus", "Skip to the step": "Zum Schritt", "Watch the clip again": "Ausschnitt erneut ansehen", "This browser cannot play the video. Skip to the step to go on.": "Dieser Browser kann das Video nicht abspielen. Gehen Sie zum Schritt, um fortzufahren.",
    Practice: "Üben", Watch: "Vorführen", "{current} of {total}": "{current} von {total}", Back: "Zurück", Next: "Weiter", Finish: "Fertig", Pause: "Pause", Retry: "Erneut versuchen",
    "Read at your pace — this continues automatically, or select Next when you are ready.": "Lesen Sie in Ruhe. Es geht automatisch weiter, oder wählen Sie Weiter.",
    "Time to read": "Lesezeit", "Nice work — you did it!": "Gut gemacht, geschafft!", "Practice again": "Noch einmal üben", "Choose an answer on the page.": "Wählen Sie eine Antwort auf der Seite.",
    "Show me": "Zeigen", "{correct} of {total} right on the first try": "{correct} von {total} beim ersten Versuch richtig", Reset: "Zurücksetzen", Language: "Sprache", "tutorial step {current}": "Lernschritt {current}",
    "Not quite. Try again.": "Nicht ganz. Versuchen Sie es erneut.", "That control is unavailable on this step. Use the highlighted control or Next.": "Dieses Element ist in diesem Schritt nicht verfügbar. Nutzen Sie das markierte Element oder Weiter.",
    "That answer does not match this step. Try again.": "Diese Antwort passt nicht zu diesem Schritt. Versuchen Sie es erneut.", "Check your answer and try again.": "Prüfen Sie Ihre Antwort und versuchen Sie es erneut.",
    "View recorded screenshot": "Bildschirmfoto anzeigen", "Recorded appearance. This image may show the result after the action.": "Aufgezeichnete Darstellung. Das Bild kann den Zustand nach der Aktion zeigen.",
    "Tourkit · Interactive tutorial": "Tourkit · Interaktives Tutorial", "Captured interface · Interactions follow the recorded workflow": "Aufgezeichnete Oberfläche · Die Interaktionen folgen dem aufgezeichneten Ablauf",
    "Practice files": "Übungsdateien", "Download {name}": "{name} herunterladen",
    "Save my results": "Meine Ergebnisse speichern", "The file holds your answers and the steps you took. Your name and what you typed are not in it.": "Die Datei enthält Ihre Antworten und die Schritte, die Sie gegangen sind. Ihr Name und Ihre Eingaben sind nicht enthalten.",
  },
};

export const playerTranslation = (language: string): Record<string, string> => STARTERS[matchLanguage(Object.keys(STARTERS), [language]) ?? ""] ?? {};
