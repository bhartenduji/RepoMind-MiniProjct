import { ArrowUpRight } from "lucide-react";
import { PageIntro } from "../components";

const posts = [
  "https://twitter.com/LexnLin/status/2050179260892029179",
  "https://twitter.com/LexnLin/status/2048791596137632126",
  "https://twitter.com/LexnLin/status/2047088354164982155",
  "https://twitter.com/LexnLin/status/2036579702471598543",
];

export default function BlogPage() {
  return (
    <main className="article-page blog-page">
      <div className="blog-wrap">
        <PageIntro label="Blog" title="Notes and threads." description={<>Selected threads from <a href="https://x.com/LexnLin" target="_blank" rel="noreferrer">@LexnLin</a> on X. Posts load as official embeds with their text and media. If an embed does not appear, use the link inside the card.</>} />
        <div className="blog-posts">
          {posts.map((post, index) => (
            <article className="post-card" key={post}>
              <div className="post-top"><span className="post-mark">𝕏</span><span>@LexnLin</span><span>{index + 1} / 4</span></div>
              <div className="post-empty" aria-hidden="true"><span>𝕏</span></div>
              <a className="post-link" href={post} target="_blank" rel="noreferrer">View post on X <ArrowUpRight size={14} /></a>
            </article>
          ))}
        </div>
      </div>
    </main>
  );
}
