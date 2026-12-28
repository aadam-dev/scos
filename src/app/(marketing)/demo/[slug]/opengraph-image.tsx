import { previewImage } from "@/components/demo/preview-image";
import { USE_CASES, findUseCase } from "@/content/demo/use-cases";

export const alt = "An exercise from the SCOS demo";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const generateStaticParams = () => USE_CASES.map((u) => ({ slug: u.slug }));

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const useCase = findUseCase((await params).slug);
  return previewImage(useCase?.title ?? "Try SCOS", useCase?.why ?? "No account needed.");
}
