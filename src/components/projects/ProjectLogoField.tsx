'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { createPortal } from 'react-dom'
import ProjectLogo from '@/components/projects/ProjectLogo'
import { validateProjectLogoFile } from '@/lib/projectLogos'
import { toast } from 'sonner'

interface ProjectLogoFieldProps {
  projectName: string
  file: File | null
  onFileChange: (file: File | null) => void
  currentLogoPath?: string | null
  onRemoveCurrent?: () => void
  disabled?: boolean
}

interface ImageDimensions {
  width: number
  height: number
}

interface CropPosition {
  x: number
  y: number
}

interface DragStart extends CropPosition {
  pointerId: number
  clientX: number
  clientY: number
}

function fittedScale(dimensions: ImageDimensions, viewportSize: number): number {
  return Math.max(viewportSize / dimensions.width, viewportSize / dimensions.height)
}

function clampPosition(position: CropPosition, imageWidth: number, imageHeight: number, viewportSize: number): CropPosition {
  const clampAxis = (offset: number, imageSize: number) => imageSize <= viewportSize
    ? (viewportSize - imageSize) / 2
    : Math.min(0, Math.max(viewportSize - imageSize, offset))

  return {
    x: clampAxis(position.x, imageWidth),
    y: clampAxis(position.y, imageHeight),
  }
}

export default function ProjectLogoField({
  projectName,
  file,
  onFileChange,
  currentLogoPath,
  onRemoveCurrent,
  disabled,
}: ProjectLogoFieldProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [cropSourceUrl, setCropSourceUrl] = useState<string | null>(null)
  const [cropSourceFile, setCropSourceFile] = useState<File | null>(null)
  const [imageDimensions, setImageDimensions] = useState<ImageDimensions | null>(null)
  const [viewportSize, setViewportSize] = useState(280)
  const [position, setPosition] = useState<CropPosition | null>(null)
  const [zoom, setZoom] = useState(1)
  const [isSavingCrop, setIsSavingCrop] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const cropViewportRef = useRef<HTMLDivElement>(null)
  const cropImageRef = useRef<HTMLImageElement>(null)
  const dragStartRef = useRef<DragStart | null>(null)

  useEffect(() => {
    if (!previewUrl) return
    return () => URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  useEffect(() => {
    if (!cropSourceUrl) return
    return () => URL.revokeObjectURL(cropSourceUrl)
  }, [cropSourceUrl])

  useEffect(() => {
    if (!cropSourceUrl || !cropViewportRef.current) return
    const observer = new ResizeObserver((entries) => {
      const size = entries[0]?.contentRect.width
      if (!size) return
      setViewportSize(size)
      setPosition((current) => {
        if (!imageDimensions) return current
        const scale = fittedScale(imageDimensions, size) * zoom
        const width = imageDimensions.width * scale
        const height = imageDimensions.height * scale
        const origin = current ?? { x: (size - width) / 2, y: (size - height) / 2 }
        return clampPosition(origin, width, height, size)
      })
    })
    observer.observe(cropViewportRef.current)
    return () => observer.disconnect()
  }, [cropSourceUrl, imageDimensions, zoom])

  useEffect(() => {
    if (!cropSourceUrl) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setCropSourceUrl(null)
        setCropSourceFile(null)
        setImageDimensions(null)
        setPosition(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [cropSourceUrl])

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null
    if (selected) {
      const error = validateProjectLogoFile(selected)
      if (error) {
        toast.error(error)
        event.target.value = ''
        return
      }
    }
    if (!selected) return
    setCropSourceFile(selected)
    setCropSourceUrl(URL.createObjectURL(selected))
    setImageDimensions(null)
    setPosition(null)
    setZoom(1)
    event.target.value = ''
  }

  function clearSelection() {
    onFileChange(null)
    setPreviewUrl(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  function cancelCrop() {
    setCropSourceUrl(null)
    setCropSourceFile(null)
    setImageDimensions(null)
    setPosition(null)
  }

  function handleCropImageLoad(event: React.SyntheticEvent<HTMLImageElement>) {
    const image = event.currentTarget
    const dimensions = { width: image.naturalWidth, height: image.naturalHeight }
    if (!dimensions.width || !dimensions.height) return
    const size = cropViewportRef.current?.clientWidth || viewportSize
    const scale = fittedScale(dimensions, size)
    setImageDimensions(dimensions)
    setViewportSize(size)
    setPosition({
      x: (size - dimensions.width * scale) / 2,
      y: (size - dimensions.height * scale) / 2,
    })
  }

  function handleZoomChange(event: React.ChangeEvent<HTMLInputElement>) {
    const nextZoom = Number(event.target.value) / 100
    if (imageDimensions) {
      const baseScale = fittedScale(imageDimensions, viewportSize)
      setPosition((current) => {
        const oldScale = baseScale * zoom
        const nextScale = baseScale * nextZoom
        const oldWidth = imageDimensions.width * oldScale
        const oldHeight = imageDimensions.height * oldScale
        const nextWidth = imageDimensions.width * nextScale
        const nextHeight = imageDimensions.height * nextScale
        const origin = current ?? { x: (viewportSize - oldWidth) / 2, y: (viewportSize - oldHeight) / 2 }
        return clampPosition({
          x: origin.x + oldWidth / 2 - nextWidth / 2,
          y: origin.y + oldHeight / 2 - nextHeight / 2,
        }, nextWidth, nextHeight, viewportSize)
      })
    }
    setZoom(nextZoom)
  }

  async function saveCrop() {
    if (!cropImageRef.current || !cropSourceFile || !imageDimensions || !position) return
    setIsSavingCrop(true)

    try {
      const canvas = document.createElement('canvas')
      const outputSize = 512
      canvas.width = outputSize
      canvas.height = outputSize
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Your browser could not prepare the cropped image.')
      const outputScale = outputSize / viewportSize
      context.drawImage(
        cropImageRef.current,
        position.x * outputScale,
        position.y * outputScale,
        renderedWidth * outputScale,
        renderedHeight * outputScale,
      )

      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, 'image/png')
      })
      if (!blob) throw new Error('Your browser could not create the cropped image.')

      const croppedFile = new File([blob], 'project-logo.png', { type: 'image/png' })
      const validationError = validateProjectLogoFile(croppedFile)
      if (validationError) throw new Error(validationError)

      onFileChange(croppedFile)
      setPreviewUrl(URL.createObjectURL(croppedFile))
      cancelCrop()
      toast.success('Crop saved. The logo will upload when you save the project.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not crop the project logo.')
    } finally {
      setIsSavingCrop(false)
    }
  }

  const scale = imageDimensions ? fittedScale(imageDimensions, viewportSize) * zoom : 1
  const renderedWidth = imageDimensions ? imageDimensions.width * scale : 0
  const renderedHeight = imageDimensions ? imageDimensions.height * scale : 0

  return (
    <div>
      <label className="mb-2 block text-sm font-semibold text-gray-700 dark:text-slate-300">
        Project Logo
      </label>
      <div className="flex items-center gap-4 rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-slate-700 dark:bg-slate-800">
        <ProjectLogo projectName={projectName} logoPath={previewUrl ? null : currentLogoPath} imageUrlOverride={previewUrl} size="lg" />
        <div className="min-w-0 flex-1">
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileChange}
            disabled={disabled}
            className="block w-full text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-white file:px-3 file:py-2 file:font-semibold file:text-slate-700 hover:file:bg-gray-100 disabled:opacity-50 dark:text-slate-300 dark:file:bg-slate-700 dark:file:text-slate-200 dark:hover:file:bg-slate-600"
          />
          <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">PNG, JPG, or WebP, up to 5 MB</p>
          {(file || currentLogoPath) && (
            <div className="mt-2 flex gap-3">
              {file && (
                <button type="button" onClick={clearSelection} disabled={disabled} className="text-xs font-bold text-blue-600 hover:text-blue-800 disabled:opacity-50">
                  Clear selection
                </button>
              )}
              {!file && currentLogoPath && onRemoveCurrent && (
                <button type="button" onClick={onRemoveCurrent} disabled={disabled} className="text-xs font-bold text-red-600 hover:text-red-800 disabled:opacity-50">
                  Remove logo
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      {cropSourceUrl && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="project-logo-crop-title"
            className="w-full max-w-lg overflow-hidden rounded-3xl border border-gray-100 bg-white text-[var(--sys-primary-text)] shadow-2xl dark:border-slate-800 dark:bg-slate-900 dark:text-white"
          >
            <header className="border-b border-gray-100 bg-gray-50/50 px-6 py-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 id="project-logo-crop-title" className="text-xl font-extrabold">
                Adjust Project Logo
              </h2>
              <p className="mt-1 text-sm font-medium text-gray-500 dark:text-slate-400">
                Drag to reposition and zoom to frame the crop.
              </p>
            </header>

            <div className="p-6">
              <div className="mx-auto w-[min(280px,calc(100vw-80px))] rounded-2xl border border-gray-200 bg-gray-50 p-2 dark:border-slate-700 dark:bg-slate-800">
                <div
                  ref={cropViewportRef}
                  className="relative aspect-square touch-none overflow-hidden rounded-xl bg-slate-900"
                  onPointerDown={(event) => {
                    if (!position || event.button !== 0) return
                    event.currentTarget.setPointerCapture(event.pointerId)
                    dragStartRef.current = {
                      pointerId: event.pointerId,
                      clientX: event.clientX,
                      clientY: event.clientY,
                      x: position.x,
                      y: position.y,
                    }
                  }}
                  onPointerMove={(event) => {
                    const start = dragStartRef.current
                    if (!start || start.pointerId !== event.pointerId || !imageDimensions) return
                    setPosition(clampPosition(
                      { x: start.x + event.clientX - start.clientX, y: start.y + event.clientY - start.clientY },
                      renderedWidth,
                      renderedHeight,
                      viewportSize,
                    ))
                  }}
                  onPointerUp={() => { dragStartRef.current = null }}
                  onPointerCancel={() => { dragStartRef.current = null }}
                  style={{ cursor: position ? 'grab' : 'default' }}
                >
                  {cropSourceUrl && (
                    <Image
                      ref={cropImageRef}
                      src={cropSourceUrl}
                      alt="Logo crop source"
                      width={imageDimensions?.width || 1200}
                      height={imageDimensions?.height || 1200}
                      unoptimized
                      draggable={false}
                      onLoad={handleCropImageLoad}
                      className={`pointer-events-none absolute select-none ${imageDimensions ? 'max-h-none max-w-none' : 'inset-0 h-full w-full object-contain'}`}
                      style={imageDimensions && position
                        ? { left: position.x, top: position.y, width: renderedWidth, height: renderedHeight }
                        : undefined}
                    />
                  )}
                  <div className="pointer-events-none absolute inset-y-0 left-1/3 border-l border-white/20" />
                  <div className="pointer-events-none absolute inset-y-0 left-2/3 border-l border-white/20" />
                  <div className="pointer-events-none absolute inset-x-0 top-1/3 border-t border-white/20" />
                  <div className="pointer-events-none absolute inset-x-0 top-2/3 border-t border-white/20" />
                  <div className="pointer-events-none absolute inset-0 rounded-xl border-2 border-dashed border-white/90 shadow-[inset_0_0_0_1px_rgba(0,0,0,0.35)]" />
                </div>
              </div>

              <div className="mt-6">
                <div className="mb-3 flex items-center justify-between text-sm font-semibold text-gray-600 dark:text-slate-300">
                  <label htmlFor="project-logo-zoom">Zoom</label>
                  <span>{Math.round(zoom * 100)}%</span>
                </div>
                <input
                  id="project-logo-zoom"
                  type="range"
                  min="25"
                  max="300"
                  step="1"
                  value={Math.round(zoom * 100)}
                  onChange={handleZoomChange}
                  className="h-1.5 w-full cursor-pointer accent-[var(--sys-primary)]"
                />
              </div>

              <div className="mt-7 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={cancelCrop}
                  disabled={isSavingCrop}
                  className="rounded-xl bg-gray-100 px-5 py-2.5 font-bold text-gray-700 transition-colors hover:bg-gray-200 disabled:opacity-50 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={saveCrop}
                  disabled={!imageDimensions || !position || isSavingCrop}
                  className="rounded-xl bg-[var(--sys-primary)] px-5 py-2.5 font-bold text-white shadow-sm transition-colors hover:bg-[#1a2333] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSavingCrop ? 'Saving...' : 'Save Crop'}
                </button>
              </div>
            </div>
          </section>
        </div>,
        document.body,
      )}
    </div>
  )
}