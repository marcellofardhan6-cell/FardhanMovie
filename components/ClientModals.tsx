"use client";

import dynamic from "next/dynamic";

const NetflixPreviewModal = dynamic(() => import("@/components/NetflixPreviewModal"), {
  ssr: false,
});

const SupportModal = dynamic(() => import("@/components/SupportModal"), {
  ssr: false,
});

export default function ClientModals() {
  return (
    <>
      <NetflixPreviewModal />
      <SupportModal />
    </>
  );
}
