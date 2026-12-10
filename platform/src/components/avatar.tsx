import { initials } from "@/lib/people-rules";

// A person's photo, or their initials in a circle when they have not added one. Without a size, the
// class name sets it (as in the page header, which is smaller on phones).
export function Avatar({ name, photo, size, className = "" }: { name: string; photo?: string | null; size?: number; className?: string }) {
  const style = size ? { width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.36)) } : undefined;
  if (photo) {
    return <img className={`face ${className}`} src={photo} alt="" width={size ?? 40} height={size ?? 40} style={style} loading="lazy" decoding="async" />;
  }
  return <span className={`face face-initials ${className}`} style={style} aria-hidden="true">{initials(name)}</span>;
}
