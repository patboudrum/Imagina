import { useRef, useState } from 'react'

interface DropProps {
  onDragEnter: (e: React.DragEvent) => void
  onDragOver: (e: React.DragEvent) => void
  onDragLeave: (e: React.DragEvent) => void
  onDrop: (e: React.DragEvent) => void
}

const hasFiles = (e: React.DragEvent): boolean => Array.from(e.dataTransfer.types).includes('Files')

/**
 * Zone où l'on dépose des fichiers du système. Ne réagit qu'aux fichiers (un glisser-déposer
 * interne, par exemple un document vers un dossier, passe son chemin).
 */
export function useFileDrop(onFiles: (files: File[]) => void): {
  dragging: boolean
  props: DropProps
} {
  const [dragging, setDragging] = useState(false)
  // dragenter/dragleave se déclenchent aussi pour les enfants : on compte les entrées.
  const depth = useRef(0)

  return {
    dragging,
    props: {
      onDragEnter: (e) => {
        if (!hasFiles(e)) return
        e.preventDefault()
        depth.current++
        setDragging(true)
      },
      onDragOver: (e) => {
        if (!hasFiles(e)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
      },
      onDragLeave: (e) => {
        if (!hasFiles(e)) return
        depth.current = Math.max(0, depth.current - 1)
        if (depth.current === 0) setDragging(false)
      },
      onDrop: (e) => {
        if (!hasFiles(e)) return
        e.preventDefault()
        depth.current = 0
        setDragging(false)
        const files = Array.from(e.dataTransfer.files)
        if (files.length > 0) onFiles(files)
      }
    }
  }
}
