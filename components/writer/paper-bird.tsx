"use client";

import { useEffect, useEffectEvent } from "react";

const BODY =
  "M872 128Q910 172 938 196Q984 206 1024 184L1052 134 1078 146 1050 128Q1034 128 1028 142L1004 172Q960 158 938 170Q904 152 872 128Z";
const BEAK = "M1052 134 1078 146 1050 128Q1040 127 1034 132Z";

/** Wings up and wings down, from design/mockups/publish-storyboard.svg. */
function Bird({ up }: { up: boolean }) {
  return (
    <>
      <path
        className="flap"
        d={up ? "M960 158Q936 110 944 76Q986 112 1008 160Z" : "M960 176Q930 206 930 244Q978 220 1006 180Z"}
      />
      <path d={BODY} />
      <path
        d={
          up
            ? "M938 176Q962 116 1010 72Q1016 130 1000 180Q966 190 938 176Z"
            : "M938 176Q950 214 984 250Q1012 216 1004 176Q966 166 938 176Z"
        }
      />
      <path className="beak" d={BEAK} />
    </>
  );
}

/**
 * The sheet folds itself into a bird and flies off (DESIGN.md, part 10). 1.6 seconds, only
 * after the server has published the post. Any key or tap ends it. The times are in
 * write.css. Shown only to people who did not ask for less motion.
 */
export function PaperBird({ onEnd }: { onEnd: () => void }) {
  const end = useEffectEvent(onEnd);
  useEffect(() => {
    const timer = setTimeout(() => end(), 1600);
    const skip = (event: Event) => {
      event.preventDefault();
      end();
    };
    window.addEventListener("keydown", skip);
    window.addEventListener("pointerdown", skip);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", skip);
      window.removeEventListener("pointerdown", skip);
    };
  }, []);

  return (
    <div className="bird-sky" aria-hidden="true">
      <svg className="bird-frame bird-1" viewBox="40 60 184 208">
        <path d="M50 72Q120 69 212 72Q210 160 211 226L181 256Q110 254 51 256Q48 160 50 72Z" />
        <path className="flap" d="M211 226Q195 228 184 225Q181 240 181 256Z" />
        <path d="M74 108h100M74 132h78" />
      </svg>
      <svg className="bird-frame bird-2" viewBox="325 60 184 208">
        <path d="M336 78Q420 76 498 80Q418 160 338 240Q334 160 336 78Z" />
        <path className="flap" d="M336 78 338 240 392 186Q362 134 336 78Z" />
      </svg>
      <svg className="bird-frame bird-3" viewBox="597 56 184 208">
        <path d="M688 66Q738 118 742 164Q716 214 690 254Q658 212 636 162Q646 116 688 66Z" />
        <path className="flap" d="M688 66Q738 118 742 164Q716 214 690 254Q692 160 688 66Z" />
        <path d="M636 162Q690 166 742 164" />
      </svg>
      <div className="bird-frame bird-4">
        <div className="bird-rise">
          <svg className="bird-up" viewBox="864 36 224 224">
            <Bird up />
          </svg>
          <svg className="bird-down" viewBox="864 36 224 224">
            <Bird up={false} />
          </svg>
        </div>
      </div>
    </div>
  );
}
