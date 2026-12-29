"use client";

import NextLink from "next/link";
import { useState, type ComponentProps } from "react";

/**
 * The workspace's link. Next loads every link in view ahead of time: about fifteen pages for one screen,
 * each checked against the database. This waits until someone points at, touches or tabs to it.
 */
export default function Link({ prefetch, onPointerEnter, onTouchStart, onFocus, ...props }: ComponentProps<typeof NextLink>) {
  const [near, setNear] = useState(false);
  return (
    <NextLink
      {...props}
      prefetch={prefetch === false ? false : near ? prefetch : false}
      onPointerEnter={(e) => { setNear(true); onPointerEnter?.(e); }}
      onTouchStart={(e) => { setNear(true); onTouchStart?.(e); }}
      onFocus={(e) => { setNear(true); onFocus?.(e); }}
    />
  );
}
