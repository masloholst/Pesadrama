import { useEffect, useState } from 'react'
import { Copy, ExternalLink, ImageIcon, Settings } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { SearchSettings } from './SearchSettings'
import type { DailyImage, SyncBackend } from './sync/types'

const DREAMINA = 'https://dreamina.capcut.com/ai-tool/home?type=image'

/** The private pictures of the day, made each morning from her prompts; only she sees them, signed in. */
export function DailyImages({ cloud, day }: { cloud: SyncBackend | null; day: string }) {
  const { t } = useTranslation()
  const [images, setImages] = useState<DailyImage[]>([])
  const [settings, setSettings] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!cloud) return
    let live = true
    cloud.getDailyImages(day).then((list) => { if (live) setImages(list) }).catch(() => { if (live) setImages([]) })
    return () => { live = false; setImages([]) }
  }, [cloud, day])

  if (!cloud) return null
  const copy = (text: string) => {
    void navigator.clipboard.writeText(text).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2000) })
  }

  return <section className="daily-images" aria-label={t('imageOfDay')}>
    <div className="daily-images-head">
      <h3><ImageIcon aria-hidden="true" />{t('imageOfDay')}</h3>
      <button type="button" className="icon-button" onClick={() => setSettings(true)} aria-label={t('imageSettings')}><Settings aria-hidden="true" /></button>
    </div>
    {images.length === 0 && <p className="tasks-empty">{t('noImages')}</p>}
    {images.map((image) => <figure key={image.source} className="daily-image">
      {image.src && <a href={image.src} target="_blank" rel="noreferrer"><img src={image.src} alt={image.prompt} loading="lazy" /></a>}
      <figcaption>
        <strong>{t(`imageSource_${image.source}`)}</strong>
        <span>{image.prompt}</span>
        {image.source === 'dreamina' && <span className="daily-image-actions">
          <button type="button" className="button secondary" onClick={() => copy(image.prompt)}><Copy aria-hidden="true" />{t(copied ? 'copied' : 'copyPrompt')}</button>
          <a className="button secondary" href={DREAMINA} target="_blank" rel="noreferrer"><ExternalLink aria-hidden="true" />Dreamina</a>
        </span>}
      </figcaption>
    </figure>)}
    {settings && <SearchSettings cloud={cloud} kind="image" onClose={() => setSettings(false)} />}
  </section>
}
