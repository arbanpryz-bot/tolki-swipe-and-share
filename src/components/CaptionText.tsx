import { Link } from "@tanstack/react-router";
export function CaptionText({ text }: { text: string }) {
  const parts = text.split(/(#[a-zA-Z0-9_]+|@[a-zA-Z0-9_.]+)/g);
  return <>{parts.map((part, index) => {
    if (part.startsWith("#")) return <Link key={index} to="/hashtag/$tag" params={{ tag: part.slice(1) }} className="font-semibold text-sky-400">{part}</Link>;
    if (part.startsWith("@")) return <Link key={index} to="/user/$username" params={{ username: part.slice(1) }} className="font-semibold text-sky-400">{part}</Link>;
    return <span key={index}>{part}</span>;
  })}</>;
}
