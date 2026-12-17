// Which files the contents-page upload accepts. Same rules as the server
// (routes/company_routes.py::_read_contents_uploads), so a bad set is refused on
// screen before anything is sent.

const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp'];
export const MAX_IMAGES = 5;
export const MAX_MB = 10;

/** The file's lower-case extension, or ''. */
function extensionOf(file: File): string {
  const name = file.name.toLowerCase();
  return name.includes('.') ? name.split('.').pop() ?? '' : '';
}

/** Why this set of files can't be sent, or null when it can. Same rules as the server. */
export function contentsFilesProblem(files: File[]): string | null {
  if (files.length === 0) return 'Choose a PDF or a screenshot of the contents page.';
  const exts = files.map(extensionOf);
  if (exts.some((ext) => ext !== 'pdf' && !IMAGE_EXTS.includes(ext))) {
    return 'Upload a PDF, PNG or JPG.';
  }
  if (exts.includes('pdf') && files.length > 1) {
    return `Upload one PDF, or up to ${MAX_IMAGES} images — not both.`;
  }
  if (files.length > MAX_IMAGES) return `Upload at most ${MAX_IMAGES} images.`;
  const tooBig = files.find((file) => file.size > MAX_MB * 1024 * 1024);
  if (tooBig) return `${tooBig.name} is over ${MAX_MB} MB. Upload a smaller file or a screenshot.`;
  return null;
}
