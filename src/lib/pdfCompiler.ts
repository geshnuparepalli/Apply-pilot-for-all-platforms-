import { jsPDF } from 'jspdf';
import type { TailoredResumeData, UserProfile } from '../types';

export interface CompiledPdfResult {
  blob: Blob;
  blobUrl: string;
  pageCount: number;
  filename: string;
}

export function compileAtsResumePdf(
  profile: UserProfile,
  tailored: TailoredResumeData
): CompiledPdfResult {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'letter',
  });

  const isCompact = tailored.pageMode === 1;
  const pageWidth = 612;
  const pageHeight = 792;
  const marginX = isCompact ? 42 : 48;
  const marginTop = isCompact ? 38 : 46;
  const marginBottom = isCompact ? 36 : 44;
  const contentWidth = pageWidth - marginX * 2;
  const bodySize = isCompact ? 9.5 : 10;
  const lineH = isCompact ? 12.5 : 13.8;

  let y = marginTop;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - marginBottom) {
      doc.addPage();
      y = marginTop;
    }
  };

  const drawSectionHeader = (title: string) => {
    ensureSpace(26);
    y += isCompact ? 8 : 11;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isCompact ? 10 : 10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(title, marginX, y);
    y += 4;
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.6);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += isCompact ? 11 : 13;
  };

  const drawWrapped = (
    text: string,
    x: number,
    maxW: number,
    fontStyle: 'normal' | 'bold' | 'italic' = 'normal',
    fontSize = bodySize,
    color: [number, number, number] = [30, 41, 59]
  ) => {
    doc.setFont('helvetica', fontStyle);
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);
    const lines = doc.splitTextToSize(text, maxW) as string[];
    for (const line of lines) {
      ensureSpace(lineH);
      doc.text(line, x, y);
      y += lineH;
    }
  };

  // Header: Candidate Name
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isCompact ? 16 : 18);
  doc.setTextColor(15, 23, 42);
  doc.text(profile.fullName || 'Candidate Name', marginX, y);
  y += isCompact ? 15 : 18;

  // Contact line
  const contactParts = [
    profile.location,
    profile.phone,
    profile.email,
    profile.linkedinUrl,
    profile.portfolioUrl,
  ]
    .map((p) => (p || '').trim())
    .filter(Boolean);

  if (contactParts.length > 0) {
    drawWrapped(
      contactParts.join('  |  '),
      marginX,
      contentWidth,
      'normal',
      isCompact ? 8.8 : 9.2,
      [71, 85, 105]
    );
  }

  // Summary
  if (tailored.summary.trim()) {
    drawSectionHeader('SUMMARY');
    drawWrapped(tailored.summary.trim(), marginX, contentWidth);
  }

  // Skills
  if (tailored.skillGroups.length > 0) {
    drawSectionHeader('SKILLS');
    for (const group of tailored.skillGroups) {
      if (!group.skills.length) continue;
      const line = `${group.category}: ${group.skills.join(', ')}`;
      drawWrapped(line, marginX, contentWidth);
    }
  }

  // Experience
  const activeExp = tailored.experience.filter((e) => e.included);
  if (activeExp.length > 0) {
    drawSectionHeader('EXPERIENCE');
    for (const exp of activeExp) {
      ensureSpace(28);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(bodySize + 0.3);
      doc.setTextColor(15, 23, 42);
      const roleLine = `${exp.role} — ${exp.company}`;
      doc.text(roleLine, marginX, y);

      const rightMeta = [exp.location, exp.dates].filter(Boolean).join(' · ');
      if (rightMeta) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(isCompact ? 8.8 : 9.2);
        doc.setTextColor(71, 85, 105);
        const w = doc.getTextWidth(rightMeta);
        if (marginX + doc.getTextWidth(roleLine) + 12 < pageWidth - marginX - w) {
          doc.text(rightMeta, pageWidth - marginX - w, y);
        } else {
          y += lineH;
          doc.text(rightMeta, marginX, y);
        }
      }
      y += lineH;

      const activeBullets = exp.bullets.filter((b) => b.included && b.text.trim());
      for (const b of activeBullets) {
        drawWrapped(`•  ${b.text.trim()}`, marginX + 8, contentWidth - 8);
      }
      y += isCompact ? 4 : 6;
    }
  }

  // Projects
  const activeProjects = tailored.projects.filter((p) => p.included);
  if (activeProjects.length > 0) {
    drawSectionHeader('PROJECTS');
    for (const proj of activeProjects) {
      ensureSpace(26);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(bodySize + 0.2);
      doc.setTextColor(15, 23, 42);
      const header = proj.techStack ? `${proj.name} (${proj.techStack})` : proj.name;
      drawWrapped(header, marginX, contentWidth, 'bold', bodySize + 0.2, [15, 23, 42]);
      const activeBullets = proj.bullets.filter((b) => b.included && b.text.trim());
      for (const b of activeBullets) {
        drawWrapped(`•  ${b.text.trim()}`, marginX + 8, contentWidth - 8);
      }
      y += isCompact ? 3 : 5;
    }
  }

  // Education
  if (profile.education.length > 0) {
    drawSectionHeader('EDUCATION');
    for (const edu of profile.education) {
      ensureSpace(18);
      const line = [edu.degree, edu.institution, edu.dates, edu.gpa ? `GPA: ${edu.gpa}` : '']
        .filter(Boolean)
        .join(' · ');
      drawWrapped(line, marginX, contentWidth);
    }
  }

  const blob = doc.output('blob');
  const blobUrl = URL.createObjectURL(blob);
  const safeName = (profile.fullName || 'Resume').replace(/[^a-zA-Z0-9]+/g, '_');
  const safeCompany = (tailored.targetCompany || 'Tailored').replace(/[^a-zA-Z0-9]+/g, '_');
  const filename = `${safeName}_${safeCompany}_ATS.pdf`;

  return {
    blob,
    blobUrl,
    pageCount: doc.getNumberOfPages(),
    filename,
  };
}

export function compileCoverLetterPdf(
  profile: UserProfile,
  company: string,
  roleTitle: string,
  coverLetterText: string
): CompiledPdfResult {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'letter',
  });
  const marginX = 54;
  const contentWidth = 612 - marginX * 2;
  let y = 54;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(profile.fullName || 'Candidate', marginX, y);
  y += 18;

  const contact = [profile.location, profile.phone, profile.email].filter(Boolean).join('  |  ');
  if (contact) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text(contact, marginX, y);
    y += 16;
  }

  doc.setDrawColor(203, 213, 225);
  doc.line(marginX, y, 612 - marginX, y);
  y += 24;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Application: ${roleTitle || 'Position'}${company ? ` — ${company}` : ''}`, marginX, y);
  y += 22;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(30, 41, 59);
  const paragraphs = coverLetterText.split(/\n{2,}/);
  for (const para of paragraphs) {
    const lines = doc.splitTextToSize(para.trim(), contentWidth) as string[];
    for (const line of lines) {
      if (y > 740) {
        doc.addPage();
        y = 54;
      }
      doc.text(line, marginX, y);
      y += 15;
    }
    y += 10;
  }

  const blob = doc.output('blob');
  const blobUrl = URL.createObjectURL(blob);
  const safeName = (profile.fullName || 'Candidate').replace(/[^a-zA-Z0-9]+/g, '_');
  const safeCompany = (company || 'CoverLetter').replace(/[^a-zA-Z0-9]+/g, '_');
  return {
    blob,
    blobUrl,
    pageCount: doc.getNumberOfPages(),
    filename: `${safeName}_${safeCompany}_CoverLetter.pdf`,
  };
}
