/**
 * Single icon surface for the app. Everything pulls from Phosphor at one
 * weight; swapping the set later means editing only this file. Default
 * size/weight come from <IconProvider> (mounted at the app root).
 */
import { IconContext } from '@phosphor-icons/react'
import type { ReactNode } from 'react'

export {
  Scan,
  Files,
  User,
  Gear,
  Images,
  FilePdf,
  Flashlight,
  X,
  Crop,
  DownloadSimple,
  ShareNetwork,
  ArrowCounterClockwise,
  Eye,
  EyeSlash,
  MagnifyingGlass,
  MagnifyingGlassPlus,
  MagnifyingGlassMinus,
  DotsThreeVertical,
  Plus,
  Minus,
  Trash,
  Warning,
} from '@phosphor-icons/react'

export function IconProvider({ children }: { children: ReactNode }) {
  return (
    <IconContext.Provider value={{ size: 20, weight: 'regular', mirrored: false }}>
      {children}
    </IconContext.Provider>
  )
}
