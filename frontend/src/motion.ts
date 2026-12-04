import { useLayoutEffect, useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

export function useHomeMotion() {
  const root = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      // Measure the stationary parent so perspective never changes the trigger distance.
      gsap.fromTo(".hero-browser", {rotationX: 25, scale: .84, y: 40}, {
        rotationX: 0, scale: 1, y: 0, ease: "none",
        scrollTrigger: {
          trigger: ".preview-scene", start: "clamp(top bottom)", end: "top 14%",
          scrub: true, invalidateOnRefresh: true
        }
      });

      const scene = root.current!.querySelector<HTMLElement>(".portfolio-cta")!;
      const stage = scene.querySelector<HTMLElement>(".brief-stage")!;
      const timeline = gsap.timeline({
        defaults: { ease: "sine.inOut" },
        scrollTrigger: { trigger: scene, start: "top top", end: "bottom bottom", scrub: true, invalidateOnRefresh: true }
      });

      // Positions are fractions of the sticky hold, independent of wheel speed.
      timeline.fromTo(".brief-heat", {scale: .48, yPercent: 32}, {scale: 1.075, yPercent: 6, duration: .30, ease: "power2.out"}, 0)
        .to(".brief-heat", {scale: 3, duration: .16}, .32)
        .fromTo(".brief-wash", {opacity: 0}, {opacity: 1, duration: .17}, .29)
        .fromTo(".brief-key", {opacity: .09, filter: "blur(12px)", scale: 1.07}, {opacity: 1, filter: "blur(0px)", scale: 1, duration: .19, ease: "power1.out"}, .02)
        .to(".brief-lead", {opacity: 0, y: () => -stage.offsetHeight * .03, scale: .95, filter: "blur(6px)", duration: .19}, .53)
        .fromTo(".brief-night", {yPercent: -104}, {yPercent: 0, duration: .28}, .59)
        .to(".brief-heat", {opacity: 0, duration: .12}, .85)
        .to(".brief-key", {y: () => -scene.querySelector<HTMLElement>(".brief-lead")!.offsetHeight / 2, duration: .15}, .75)
        .to({}, {duration: .03}, .97);

      const reveal = (selector: string, scale = 1) => {
        root.current!.querySelectorAll<HTMLElement>(selector).forEach((el, index) => {
          const column = el.previousElementSibling && el.previousElementSibling.getBoundingClientRect().top === el.getBoundingClientRect().top ? index % 6 : 0;
          gsap.from(el, { y: scale === 1 ? 28 : 39, scale, opacity: 0, ease: "power2.out",
            scrollTrigger: {trigger: el, start: "top 99%", end: () => "+=" + (110 + column * 14), scrub: true, invalidateOnRefresh: true} });
        });
      };
      reveal(".home-section-head, .feature-copy, .sponsor-grid > a, .sponsor-names > span, .faq-item, .support-panel, .tastecode-copy, .rm-studio-heading, .rm-faq details, .rm-capabilities > button");
      reveal(".feature-visual, .compare-card, .install-card, .tastecode-window, .rm-console-frame", .96);
      root.current!.querySelectorAll<HTMLElement>(".feature-visual, .tastecode-window").forEach(panel => {
        const rows = panel.querySelectorAll(".bean-row, .report-row, .roast-step, .tc-step");
        const bars = panel.querySelectorAll(".chart-bars i");
        const controls = { trigger: panel, start: "top 88%", end: "center 50%", scrub: true };
        if (rows.length) gsap.from(rows, {y: 12, opacity: 0, stagger: .12, ease: "power2.out", scrollTrigger: controls});
        if (bars.length) gsap.from(bars, {scaleY: 0, transformOrigin: "bottom", stagger: .08, ease: "power2.out", scrollTrigger: controls});
      });
      // Font swaps and loaded media can move the scene after initial measurement.
      const sizeObserver = new ResizeObserver(() => ScrollTrigger.refresh());
      sizeObserver.observe(root.current!);
      ScrollTrigger.refresh();
      return () => sizeObserver.disconnect();
    }, root);
    return () => media.revert();
  }, []);
  return root;
}

export function useFooterMotion() {
  const root = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      const timeline = gsap.timeline({scrollTrigger: {
        trigger: root.current, start: "top 70%", end: "bottom bottom", scrub: true, invalidateOnRefresh: true
      }});
      timeline.from(".wordmark-glow", {opacity: .55, scaleX: .72, scaleY: .42, yPercent: 14, duration: 1}, 0)
        .from(".footer-wordmark span", {yPercent: 55, stagger: .035, duration: .55, ease: "power2.out"}, .10);
    }, root);
    return () => media.revert();
  }, []);
  return root;
}
