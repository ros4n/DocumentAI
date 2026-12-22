import { Button } from '../components/ui/button'

interface LandingPageProps {
  onGetStarted: () => void
  onLogin: () => void
}

const STEPS = [
  { title: 'Scan it', body: 'Use the camera, a photo or a PDF. Snappy straightens the page and evens out the light.' },
  { title: 'Check the blanks', body: 'Each field it finds is outlined on the page. Move, rename or add boxes where it missed one.' },
  { title: 'Fill and send', body: 'Your saved details go into place. Change any value, then share the form or save it as a PDF.' },
]

const PRIVACY = [
  {
    q: 'Where is my form read?',
    a: 'On the Snappy server while you are signed in. If the server cannot be reached, it is read on your phone instead.',
  },
  {
    q: 'What is kept?',
    a: 'Forms you read, or fill and save, stay in your account with a small preview and their text. You can delete any of them.',
  },
  {
    q: 'Does it sign for me?',
    a: 'No. Signature fields are left blank for you.',
  },
]

function Shot({ src, alt, eager = false }: { src: string; alt: string; eager?: boolean }) {
  return (
    <img
      src={src}
      alt={alt}
      width={824}
      height={1830}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : 'auto'}
      decoding="async"
      className="mx-auto h-auto w-full max-w-[300px] rounded-[28px] border border-border-strong"
    />
  )
}

export default function LandingPage({ onGetStarted, onLogin }: LandingPageProps) {
  return (
    <div data-landing className="theme-light min-h-[100dvh] w-full bg-surface-page text-text">
      <header className="mx-auto flex h-18 max-w-5xl items-center justify-between px-5">
        <span className="flex items-center gap-2.5 text-xl font-semibold">
          <img src="/icon.svg" alt="" className="size-8" />
          Snappy
        </span>
        <Button variant="text" onClick={onLogin} className="-mr-4">Log in</Button>
      </header>

      <main className="mx-auto max-w-5xl px-5">
        <section className="grid items-center gap-12 pb-20 pt-10 md:grid-cols-[1.3fr_1fr] md:pt-16">
          <div>
            <h1 className="text-[40px] font-semibold leading-[1.08] tracking-tight md:text-6xl">
              Fill any paper form from your phone.
            </h1>
            <p className="mt-5 max-w-[40ch] text-lg leading-relaxed text-text-muted">
              Scan the form and Snappy writes in your name, address and other saved details.
            </p>
            <Button className="mt-8" onClick={onGetStarted}>Create an account</Button>
          </div>
          <Shot src="/landing/app-scan.webp" alt="Snappy with a scanned library membership form, ready to fill" eager />
        </section>

        <section className="grid items-center gap-12 border-t border-border py-20 md:grid-cols-[1fr_1.3fr]">
          <Shot src="/landing/app-filled.webp" alt="The same form with name, address and phone number filled in" />
          <ol className="flex flex-col gap-8">
            {STEPS.map((s) => (
              <li key={s.title}>
                <h2 className="text-2xl font-semibold">{s.title}</h2>
                <p className="mt-2 max-w-[46ch] leading-relaxed text-text-muted">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="border-t border-border py-20">
          <h2 className="text-2xl font-semibold">Before you scan something private</h2>
          <dl className="mt-8 grid gap-8 md:grid-cols-3">
            {PRIVACY.map((p) => (
              <div key={p.q}>
                <dt className="font-semibold">{p.q}</dt>
                <dd className="mt-2 leading-relaxed text-text-muted">{p.a}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>

      <footer className="border-t border-border">
        <p className="mx-auto max-w-5xl px-5 py-8 text-sm text-text-muted">
          &copy; {new Date().getFullYear()} Snappy
        </p>
      </footer>
    </div>
  )
}
