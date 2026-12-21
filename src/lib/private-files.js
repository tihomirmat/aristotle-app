import { base44 } from "@/api/base44Client";

// Kratkotrajna povezava za obdelavo. V podatkovno zbirko spada samo file_uri.
export async function uploadForProcessing(file) {
  const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
  if (!file_uri) throw new Error("Zasebno nalaganje ni uspelo.");
  const { signed_url } = await base44.integrations.Core.CreateFileSignedUrl({ file_uri, expires_in: 600 });
  if (!signed_url) throw new Error("Datoteke ni mogoče odpreti za obdelavo.");
  return { file_url: signed_url, file_uri };
}
