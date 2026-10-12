/** A real screenshot inside a drawn browser window. */
export default function BrowserFrame({ src, alt, url, width, height, className = "" }: { src: string; alt: string; url: string; width: number; height: number; className?: string }) {
  return (
    <figure className={`m-0 overflow-hidden rounded-2xl border border-white/10 bg-[#0d0c15] shadow-[0_30px_80px_-20px_rgb(0_0_0_/_0.8),0_0_0_1px_rgb(255_255_255_/_0.03)] ${className}`}>
      <div className="flex h-7 items-center gap-1.5 border-b border-white/[0.07] bg-white/[0.03] px-3" aria-hidden>
        <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]/80" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]/80" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]/80" />
        <span className="ml-3 truncate rounded-md bg-black/40 px-2.5 py-0.5 font-mono text-[10.5px] text-ink-dim">{url}</span>
      </div>
      <img src={src} alt={alt} width={width} height={height} decoding="async" className="block h-auto w-full" />
    </figure>
  );
}
