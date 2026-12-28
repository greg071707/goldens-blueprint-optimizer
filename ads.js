// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
// One quiet ad spot per page. Nothing loads and nothing shows until both values below are filled in.
// They come from Google AdSense: Ads > By ad unit > Display ads. Leave "Auto ads" off in AdSense,
// or Google will add its own pop-up style ads on top of this one.
const AD_CLIENT = ""; // like "ca-pub-1234567890123456"
const AD_SLOT = "";   // like "1234567890"

const box = document.querySelector("[data-ad]");
if (box && AD_CLIENT && AD_SLOT) {
  box.hidden = false;
  // Wait until the spot is nearly on screen, so ads never slow the tool down and are only counted when seen.
  const seen = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting && e.boundingClientRect.width > 0)) return;
    seen.disconnect();
    const ad = document.createElement("ins");
    ad.className = "adsbygoogle";
    Object.assign(ad.dataset, { adClient: AD_CLIENT, adSlot: AD_SLOT });
    box.append(ad);
    const js = document.createElement("script");
    js.async = true;
    js.crossOrigin = "anonymous";
    js.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + AD_CLIENT;
    // Ad blocker or network trouble: fold the empty box away.
    js.onerror = () => { box.hidden = true; };
    document.head.append(js);
    (window.adsbygoogle = window.adsbygoogle || []).push({});
  }, { rootMargin: "200px" });
  seen.observe(box);
}
