import { MEDIA_CONFIG } from '../config';

/**
 * Converts internal Docker URLs to external URLs for browser access
 * This is needed because the browser can't resolve internal Docker hostnames
 */
export function fixImageUrl(imageUrl: string | null | undefined): string | null {
  if (!imageUrl) return null;
  
  // If it's already an external URL, return as is
  if (imageUrl.startsWith('http://django-backend:8000') || imageUrl.startsWith('https://pmcs.site')) {
    return imageUrl.replace('http://django-backend:8000', MEDIA_CONFIG.baseUrl);
  }
  
  // If it's a relative URL, prepend the media base URL
  if (imageUrl.startsWith('/media/')) {
    return `${MEDIA_CONFIG.baseUrl}${imageUrl}`;
  }
  
  // If it's already a full external URL, return as is
  if (imageUrl.startsWith('http')) {
    return imageUrl;
  }
  
  // Default case: prepend media base URL
  return `${MEDIA_CONFIG.baseUrl}/media/${imageUrl}`;
}

/**
 * Fixes image URLs in a job object
 */
export function fixJobImageUrls(job: any): any {
  if (!job) return job;
  
  // Fix main image_urls array
  if (job.image_urls && Array.isArray(job.image_urls)) {
    job.image_urls = job.image_urls.map((url: string) => fixImageUrl(url));
  }
  
  // Fix images array
  if (job.images && Array.isArray(job.images)) {
    job.images = job.images.map((image: any) => ({
      ...image,
      image_url: fixImageUrl(image.image_url)
    }));
  }
  
  // Fix profile_image
  if (job.profile_image) {
    job.profile_image = fixImageUrl(job.profile_image);
  }
  
  return job;
}

/**
 * Fixes image URLs in an array of jobs
 */
export function fixJobsImageUrls(jobs: any[]): any[] {
  return jobs.map(job => fixJobImageUrls(job));
} 