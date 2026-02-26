"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function VideosPage() {
  const router = useRouter();
  
  useEffect(() => {
    // Redirect to content page with updates tab
    router.replace("/content?tab=updates");
  }, [router]);
  
  return (
    <div className="p-6 text-gray-400">
      Redirecting to Content...
    </div>
  );
}
