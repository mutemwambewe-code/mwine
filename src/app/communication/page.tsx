'use client';

import { CommunicationCenter } from "@/components/communication/communication-center";
import { Suspense } from "react";

export default function CommunicationPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
        <CommunicationCenter />
    </Suspense>
  );
}


