import * as mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';
import JSZip from 'jszip';

// Configure PDF.js worker
// We use a CDN for the worker to avoid complex Vite configuration issues in this environment
pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

export async function parseDocx(file: File): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  return result.value;
}

export async function parsePdf(file: File): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  let fullText = '';
  
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item: any) => item.str)
      .join(' ');
    fullText += pageText + '\n';
  }
  
  return fullText;
}

export async function parsePptx(file: File): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(arrayBuffer);
  let fullText = '';

  // PPTX structure: slides are in ppt/slides/slideN.xml
  const slideFiles = Object.keys(zip.files).filter(name => 
    name.startsWith('ppt/slides/slide') && name.endsWith('.xml')
  ).sort((a, b) => {
    const numA = parseInt(a.replace(/[^\d]/g, ''));
    const numB = parseInt(b.replace(/[^\d]/g, ''));
    return numA - numB;
  });

  for (const slidePath of slideFiles) {
    const content = await zip.file(slidePath)?.async('text');
    if (content) {
      // Extract text from <a:t> tags
      const textMatches = content.match(/<a:t>([^<]*)<\/a:t>/g);
      if (textMatches) {
        const slideText = textMatches
          .map(match => match.replace(/<\/?a:t>/g, ''))
          .join(' ');
        fullText += `Slide: ${slideText}\n\n`;
      }
    }
  }

  // Also check notes in ppt/notesSlides/notesSlideN.xml
  const notesFiles = Object.keys(zip.files).filter(name => 
    name.startsWith('ppt/notesSlides/notesSlide') && name.endsWith('.xml')
  );

  for (const notesPath of notesFiles) {
    const content = await zip.file(notesPath)?.async('text');
    if (content) {
      const textMatches = content.match(/<a:t>([^<]*)<\/a:t>/g);
      if (textMatches) {
        const notesText = textMatches
          .map(match => match.replace(/<\/?a:t>/g, ''))
          .join(' ');
        fullText += `Speaker Note: ${notesText}\n\n`;
      }
    }
  }

  return fullText;
}

export async function parseDocument(file: File): Promise<string> {
  const extension = file.name.split('.').pop()?.toLowerCase();
  
  switch (extension) {
    case 'docx':
      return parseDocx(file);
    case 'pdf':
      return parsePdf(file);
    case 'pptx':
      return parsePptx(file);
    case 'txt':
      return file.text();
    default:
      throw new Error(`Unsupported file type: .${extension}`);
  }
}
