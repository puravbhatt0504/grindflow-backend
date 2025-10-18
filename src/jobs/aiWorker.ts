import { v4 as uuidv4 } from 'uuid';
import { supabaseService } from '../services/supabase';
import { 
  rateDocument, 
  generateFlowMap, 
  generateQuiz, 
  generateImage,
  extractTextFromFile,
  validateAIRating,
  validateFlowMap,
  validateQuiz
} from '../services/ai';

export interface AIJob {
  id: string;
  documentId: string;
  userId: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  createdAt: Date;
  startedAt?: Date;
  completedAt?: Date;
  error?: string;
  progress: number; // 0-100
}

export interface AIJobResult {
  rating?: {
    score: number;
    critique: string;
    breakdown: {
      clarity: number;
      depth: number;
      conciseness: number;
    };
  };
  flowMap?: {
    tasks: Array<{
      task: string;
      duration: number;
      description?: string;
    }>;
    totalDuration: number;
    difficulty: 'beginner' | 'intermediate' | 'advanced';
  };
  quiz?: {
    questions: Array<{
      q: string;
      type: 'multiple_choice' | 'short_answer' | 'true_false';
      options?: string[];
      answer: string;
      explanation?: string;
    }>;
    totalQuestions: number;
    estimatedTime: number;
  };
  imagePath?: string;
}

class AIWorker {
  private jobs: Map<string, AIJob> = new Map();
  private isProcessing: boolean = false;
  private processingQueue: string[] = [];

  constructor() {
    // Start the worker
    this.startWorker();
  }

  // Create a new AI processing job
  async createJob(documentId: string, userId: string): Promise<string> {
    const jobId = uuidv4();
    const job: AIJob = {
      id: jobId,
      documentId,
      userId,
      status: 'pending',
      createdAt: new Date(),
      progress: 0
    };

    this.jobs.set(jobId, job);
    this.processingQueue.push(jobId);

    console.log(`Created AI job ${jobId} for document ${documentId}`);
    return jobId;
  }

  // Get job status
  getJobStatus(jobId: string): AIJob | null {
    return this.jobs.get(jobId) || null;
  }

  // Start the background worker
  private startWorker(): void {
    setInterval(async () => {
      if (!this.isProcessing && this.processingQueue.length > 0) {
        const jobId = this.processingQueue.shift();
        if (jobId) {
          await this.processJob(jobId);
        }
      }
    }, 1000); // Check every second
  }

  // Process a single job
  private async processJob(jobId: string): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job) {
      console.error(`Job ${jobId} not found`);
      return;
    }

    this.isProcessing = true;
    job.status = 'processing';
    job.startedAt = new Date();
    job.progress = 0;

    try {
      console.log(`Processing AI job ${jobId} for document ${job.documentId}`);

      // Get document information
      const document = await supabaseService.getDocument(job.documentId);
      if (!document) {
        throw new Error('Document not found');
      }

      // Get file from storage
      const { data: fileData, error: fileError } = await supabaseService.getClient()
        .storage
        .from(supabaseService.getStorageBucket())
        .download(document.storage_path);

      if (fileError || !fileData) {
        throw new Error(`Failed to download file: ${fileError?.message || 'File not found'}`);
      }

      // Convert file to buffer
      const fileBuffer = Buffer.from(await fileData.arrayBuffer());
      job.progress = 10;

      // Extract text from file
      console.log(`Extracting text from document ${job.documentId}`);
      const extractedText = await extractTextFromFile(fileBuffer, document.content_type || '');
      job.progress = 20;

      // Process AI tasks in parallel for better performance
      const [rating, flowMap, quiz] = await Promise.all([
        this.processDocumentRating(extractedText, job),
        this.processFlowMapGeneration(extractedText, job),
        this.processQuizGeneration(extractedText, job)
      ]);

      job.progress = 80;

      // Generate image
      console.log(`Generating image for document ${job.documentId}`);
      const imageResult = await this.processImageGeneration(extractedText, job);
      job.progress = 90;

      // Save results to database
      await this.saveJobResults(job, {
        rating,
        flowMap,
        quiz,
        imagePath: imageResult
      });

      job.progress = 100;
      job.status = 'completed';
      job.completedAt = new Date();

      console.log(`Completed AI job ${jobId} for document ${job.documentId}`);

      // Broadcast realtime update if document is shared
      await this.broadcastUpdate(job);

    } catch (error) {
      console.error(`AI job ${jobId} failed:`, error);
      job.status = 'failed';
      job.error = error instanceof Error ? error.message : 'Unknown error';
      job.completedAt = new Date();
    } finally {
      this.isProcessing = false;
    }
  }

  // Process document rating
  private async processDocumentRating(text: string, job: AIJob): Promise<any> {
    try {
      console.log(`Rating document ${job.documentId}`);
      const rating = await rateDocument(text);
      
      if (!validateAIRating(rating)) {
        throw new Error('Invalid AI rating response');
      }

      job.progress = Math.min(job.progress + 15, 75);
      return rating;
    } catch (error) {
      console.error(`Error rating document ${job.documentId}:`, error);
      throw error;
    }
  }

  // Process flow map generation
  private async processFlowMapGeneration(text: string, job: AIJob): Promise<any> {
    try {
      console.log(`Generating flow map for document ${job.documentId}`);
      const flowMap = await generateFlowMap(text);
      
      if (!validateFlowMap(flowMap)) {
        throw new Error('Invalid flow map response');
      }

      job.progress = Math.min(job.progress + 15, 75);
      return flowMap;
    } catch (error) {
      console.error(`Error generating flow map for document ${job.documentId}:`, error);
      throw error;
    }
  }

  // Process quiz generation
  private async processQuizGeneration(text: string, job: AIJob): Promise<any> {
    try {
      console.log(`Generating quiz for document ${job.documentId}`);
      const quiz = await generateQuiz(text);
      
      if (!validateQuiz(quiz)) {
        throw new Error('Invalid quiz response');
      }

      job.progress = Math.min(job.progress + 15, 75);
      return quiz;
    } catch (error) {
      console.error(`Error generating quiz for document ${job.documentId}:`, error);
      throw error;
    }
  }

  // Process image generation
  private async processImageGeneration(text: string, job: AIJob): Promise<string | undefined> {
    try {
      console.log(`Generating image for document ${job.documentId}`);
      
      // Create a prompt from the text
      const prompt = this.createImagePrompt(text);
      const imageResult = await generateImage(prompt);

      // Upload image to storage
      const imagePath = `images/${job.documentId}/${uuidv4()}.png`;
      await supabaseService.uploadFile(imagePath, imageResult.imageBuffer, 'image/png');

      job.progress = Math.min(job.progress + 10, 90);
      return imagePath;
    } catch (error) {
      console.error(`Error generating image for document ${job.documentId}:`, error);
      // Don't throw error for image generation failure - it's not critical
      return undefined;
    }
  }

  // Create image prompt from text
  private createImagePrompt(text: string): string {
    // Extract key concepts and create a visual prompt
    const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 10);
    const keyConcepts = sentences.slice(0, 3).map(s => s.trim().substring(0, 50));
    
    return `Educational infographic showing: ${keyConcepts.join(', ')}. Clean, modern design with icons and diagrams.`;
  }

  // Save job results to database
  private async saveJobResults(job: AIJob, results: AIJobResult): Promise<void> {
    try {
      const { documentId } = job;

      // Update or create document metadata
      const metadataUpdate: any = {
        ai_rating: results.rating?.score || null,
        ai_critique: results.rating?.critique || null,
        flow_map_text: results.flowMap || null,
        flow_map_image_path: results.imagePath || null
      };

      // Check if metadata exists
      const { data: existingMetadata } = await supabaseService.getClient()
        .from('documents_metadata')
        .select('document_id')
        .eq('document_id', documentId)
        .single();

      if (existingMetadata) {
        // Update existing metadata
        await supabaseService.updateDocumentMetadata(documentId, metadataUpdate);
      } else {
        // Create new metadata
        await supabaseService.createDocumentMetadata({
          document_id: documentId,
          ...metadataUpdate
        });
      }

      // Create quiz if generated
      if (results.quiz) {
        const quiz = await supabaseService.createQuiz({
          document_id: documentId,
          questions: results.quiz
        });

        // Update metadata with quiz_id
        await supabaseService.updateDocumentMetadata(documentId, {
          quiz_id: quiz.id
        });
      }

      console.log(`Saved AI job results for document ${documentId}`);
    } catch (error) {
      console.error(`Error saving job results for document ${job.documentId}:`, error);
      throw error;
    }
  }

  // Broadcast realtime update
  private async broadcastUpdate(job: AIJob): Promise<void> {
    try {
      // Check if document is shared
      const { data: metadata } = await supabaseService.getClient()
        .from('documents_metadata')
        .select('is_shared')
        .eq('document_id', job.documentId)
        .single();

      if (metadata?.is_shared) {
        // Get updated document with metadata
        const document = await supabaseService.getDocument(job.documentId);
        if (document) {
          await supabaseService.broadcastFeedUpdate(job.documentId, document.documents_metadata);
        }
      }
    } catch (error) {
      console.error(`Error broadcasting update for document ${job.documentId}:`, error);
      // Don't throw error - broadcasting failure shouldn't fail the job
    }
  }

  // Get processing statistics
  getStats(): {
    totalJobs: number;
    pendingJobs: number;
    processingJobs: number;
    completedJobs: number;
    failedJobs: number;
    isProcessing: boolean;
  } {
    const jobs = Array.from(this.jobs.values());
    
    return {
      totalJobs: jobs.length,
      pendingJobs: jobs.filter(j => j.status === 'pending').length,
      processingJobs: jobs.filter(j => j.status === 'processing').length,
      completedJobs: jobs.filter(j => j.status === 'completed').length,
      failedJobs: jobs.filter(j => j.status === 'failed').length,
      isProcessing: this.isProcessing
    };
  }

  // Clean up old completed jobs (optional)
  cleanupOldJobs(maxAgeHours: number = 24): void {
    const cutoffTime = new Date(Date.now() - maxAgeHours * 60 * 60 * 1000);
    
    for (const [jobId, job] of this.jobs.entries()) {
      if (
        (job.status === 'completed' || job.status === 'failed') &&
        job.completedAt &&
        job.completedAt < cutoffTime
      ) {
        this.jobs.delete(jobId);
        console.log(`Cleaned up old job ${jobId}`);
      }
    }
  }
}

// Export singleton instance
export const aiWorker = new AIWorker();
export default aiWorker;
