'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import Image from 'next/image'
import { projectLogoUrl } from '@/lib/projectLogos'

interface ProjectLogoProps {
  projectName: string
  logoPath?: string | null
  imageUrlOverride?: string | null
  size?: 'sm' | 'md' | 'lg'
}

const SIZE_CLASSES = {
  sm: 'h-9 w-9 rounded-lg text-sm',
  md: 'h-12 w-12 rounded-xl text-lg',
  lg: 'h-16 w-16 rounded-2xl text-2xl',
}

export default function ProjectLogo({ projectName, logoPath, imageUrlOverride, size = 'md' }: ProjectLogoProps) {
  const [isOpen, setIsOpen] = useState(false)
  const imageUrl = imageUrlOverride || projectLogoUrl(logoPath)
  const sizeClass = SIZE_CLASSES[size]

  useEffect(() => {
    if (!isOpen) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsOpen(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen])

  const logoContent = imageUrl ? (
    <Image src={imageUrl} alt={`${projectName} logo`} width={64} height={64} unoptimized className="h-full w-full object-contain" />
  ) : (
    <span aria-hidden="true">{projectName.trim().charAt(0).toUpperCase() || '?'}</span>
  )

  if (!imageUrl) {
    return (
      <span className={`inline-flex shrink-0 items-center justify-center overflow-hidden border border-gray-200 bg-white font-black text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 ${sizeClass}`}>
        {logoContent}
      </span>
    )
  }

  return (
    <>
      <button
        type="button"
        aria-label={`View ${projectName} logo`}
        title="View logo"
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          setIsOpen(true)
        }}
        className={`relative z-20 inline-flex shrink-0 cursor-zoom-in items-center justify-center overflow-hidden border border-gray-200 bg-white font-black text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 ${sizeClass}`}
      >
        {logoContent}
      </button>
      {isOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setIsOpen(false)}
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${projectName} logo preview`}
            className="relative flex max-h-[90vh] max-w-[92vw] items-center justify-center rounded-xl bg-slate-950 p-3 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close logo preview"
              className="absolute -right-3 -top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-slate-900 text-xl font-bold text-white shadow-lg"
            >
              x
            </button>
            <Image
              src={imageUrl}
              alt={`${projectName} logo`}
              width={1200}
              height={1200}
              unoptimized
              className="h-auto max-h-[84vh] w-auto max-w-[88vw] object-contain"
            />
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}