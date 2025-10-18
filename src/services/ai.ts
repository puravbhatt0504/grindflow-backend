// Mock AI Service for GrindFlow
// TODO: Replace with actual AI API calls (Gemini, Imagen, etc.)

export interface DocumentRating {
  score: number;
  critique: string;
  breakdown: {
    clarity: number;
    depth: number;
    conciseness: number;
  };
}

export interface FlowMapTask {
  task: string;
  duration: number; // in minutes
  description?: string;
}

export interface FlowMap {
  tasks: FlowMapTask[];
  totalDuration: number;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
}

export interface QuizQuestion {
  q: string;
  type: 'multiple_choice' | 'short_answer' | 'true_false';
  options?: string[];
  answer: string;
  explanation?: string;
}

export interface Quiz {
  questions: QuizQuestion[];
  totalQuestions: number;
  estimatedTime: number; // in minutes
}

export interface GeneratedImage {
  imageBuffer: Buffer;
  prompt: string;
  style: string;
}

// Mock document rating function
export async function rateDocument(text: string): Promise<DocumentRating> {
  // Simulate AI processing delay
  await new Promise(resolve => setTimeout(resolve, 1000 + Math.random() * 2000));

  // Mock rating based on text characteristics
  const wordCount = text.split(/\s+/).length;
  const sentenceCount = text.split(/[.!?]+/).length;
  const avgWordsPerSentence = wordCount / sentenceCount;
  
  // Simulate different quality levels
  let baseScore = 5;
  if (wordCount > 500) baseScore += 1;
  if (avgWordsPerSentence < 20) baseScore += 1;
  if (text.includes('summary') || text.includes('conclusion')) baseScore += 1;
  if (text.includes('example') || text.includes('for instance')) baseScore += 1;
  
  const score = Math.min(10, Math.max(1, baseScore + (Math.random() - 0.5) * 2));
  
  const critiques = [
    "Well-structured and comprehensive study material with clear explanations.",
    "Good coverage of key concepts with practical examples included.",
    "Solid foundation material, could benefit from more detailed explanations.",
    "Excellent organization and flow, very easy to follow.",
    "Comprehensive content with good use of examples and summaries.",
    "Well-written notes with clear structure and good depth.",
    "Good material but could use more visual aids or diagrams.",
    "Solid study guide with practical applications included."
  ];

  const critique = critiques[Math.floor(Math.random() * critiques.length)];
  
  return {
    score: Math.round(score * 10) / 10,
    critique,
    breakdown: {
      clarity: Math.min(10, Math.max(1, score + (Math.random() - 0.5) * 2)),
      depth: Math.min(10, Math.max(1, score + (Math.random() - 0.5) * 2)),
      conciseness: Math.min(10, Math.max(1, score + (Math.random() - 0.5) * 2))
    }
  };
}

// Mock flow map generation
export async function generateFlowMap(text: string): Promise<FlowMap> {
  // Simulate AI processing delay
  await new Promise(resolve => setTimeout(resolve, 1500 + Math.random() * 2000));

  const wordCount = text.split(/\s+/).length;
  const difficulty = wordCount > 1000 ? 'advanced' : wordCount > 500 ? 'intermediate' : 'beginner';
  
  const taskTemplates = {
    beginner: [
      { task: "Read Introduction", duration: 5, description: "Get familiar with the main concepts" },
      { task: "Highlight Key Points", duration: 8, description: "Identify the most important information" },
      { task: "Create Summary", duration: 10, description: "Write a brief summary in your own words" },
      { task: "Self-Test", duration: 7, description: "Quiz yourself on the main points" }
    ],
    intermediate: [
      { task: "Skim Overview", duration: 3, description: "Quick scan to understand structure" },
      { task: "Deep Read", duration: 15, description: "Thoroughly read and understand concepts" },
      { task: "Take Notes", duration: 12, description: "Create detailed notes with examples" },
      { task: "Practice Problems", duration: 20, description: "Work through related exercises" },
      { task: "Review & Connect", duration: 10, description: "Connect ideas and review gaps" }
    ],
    advanced: [
      { task: "Quick Scan", duration: 2, description: "Identify key sections and structure" },
      { task: "Critical Analysis", duration: 25, description: "Analyze concepts and their relationships" },
      { task: "Synthesize Information", duration: 18, description: "Create comprehensive understanding" },
      { task: "Apply Knowledge", duration: 30, description: "Solve complex problems and scenarios" },
      { task: "Teach Others", duration: 15, description: "Explain concepts to solidify understanding" }
    ]
  };

  const tasks = taskTemplates[difficulty];
  const totalDuration = tasks.reduce((sum, task) => sum + task.duration, 0);

  return {
    tasks,
    totalDuration,
    difficulty
  };
}

// Mock quiz generation
export async function generateQuiz(text: string): Promise<Quiz> {
  // Simulate AI processing delay
  await new Promise(resolve => setTimeout(resolve, 2000 + Math.random() * 3000));

  // Extract key concepts (mock)
  const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 10);
  const keyConcepts = sentences.slice(0, 5).map(s => s.trim());
  
  const questions: QuizQuestion[] = keyConcepts.map((concept, index) => {
    const questionTypes = ['multiple_choice', 'short_answer', 'true_false'];
    const type = questionTypes[index % questionTypes.length] as 'multiple_choice' | 'short_answer' | 'true_false';
    
    switch (type) {
      case 'multiple_choice':
        return {
          q: `What is the main idea discussed in: "${concept.substring(0, 50)}..."?`,
          type: 'multiple_choice',
          options: [
            'Option A - Correct answer',
            'Option B - Distractor',
            'Option C - Another distractor',
            'Option D - Final distractor'
          ],
          answer: 'Option A - Correct answer',
          explanation: 'This is the correct answer because...'
        };
      
      case 'short_answer':
        return {
          q: `Explain the concept mentioned in: "${concept.substring(0, 50)}..."`,
          type: 'short_answer',
          answer: 'A detailed explanation of the concept...',
          explanation: 'This answer demonstrates understanding of the key concept.'
        };
      
      case 'true_false':
        return {
          q: `True or False: The statement "${concept.substring(0, 30)}..." is accurate.`,
          type: 'true_false',
          answer: 'True',
          explanation: 'This statement is true because...'
        };
      
      default:
        return {
          q: `Question about: "${concept.substring(0, 50)}..."`,
          type: 'short_answer',
          answer: 'Answer here...',
          explanation: 'Explanation here...'
        };
    }
  });

  return {
    questions,
    totalQuestions: questions.length,
    estimatedTime: questions.length * 2 // 2 minutes per question
  };
}

// Mock image generation
export async function generateImage(prompt: string): Promise<GeneratedImage> {
  // Simulate AI processing delay
  await new Promise(resolve => setTimeout(resolve, 3000 + Math.random() * 4000));

  // Generate a mock image buffer (in real implementation, this would be an actual image)
  const mockImageData = Buffer.from(
    `Mock image data for prompt: "${prompt}"\n` +
    `Generated at: ${new Date().toISOString()}\n` +
    `Size: 1024x768 pixels\n` +
    `Style: Educational infographic\n`.repeat(100) // Simulate larger buffer
  );

  return {
    imageBuffer: mockImageData,
    prompt,
    style: 'educational_infographic'
  };
}

// Helper function to extract text from different file types (mock)
export async function extractTextFromFile(fileBuffer: Buffer, contentType: string): Promise<string> {
  // Simulate text extraction delay
  await new Promise(resolve => setTimeout(resolve, 500 + Math.random() * 1000));

  // Mock text extraction based on content type
  if (contentType.includes('text/')) {
    return fileBuffer.toString('utf-8');
  }
  
  if (contentType.includes('pdf')) {
    // Mock PDF text extraction
    return `
# Study Notes: Advanced Mathematics

## Chapter 1: Linear Algebra
Linear algebra is the branch of mathematics concerning linear equations, linear functions, and their representations through matrices and vector spaces.

### Key Concepts:
- Vector spaces and subspaces
- Linear transformations
- Eigenvalues and eigenvectors
- Matrix operations

### Examples:
Consider the matrix A = [1 2; 3 4]. The determinant is calculated as:
det(A) = (1)(4) - (2)(3) = 4 - 6 = -2

## Chapter 2: Calculus
Calculus is the mathematical study of continuous change, in the same way that geometry is the study of shape and algebra is the study of generalizations of arithmetic operations.

### Derivatives:
The derivative of a function f(x) at a point x is the limit of the difference quotient as h approaches zero.

### Integration:
Integration is the reverse process of differentiation, used to find areas, volumes, and other quantities.
    `.trim();
  }

  if (contentType.includes('word') || contentType.includes('document')) {
    // Mock Word document extraction
    return `
# Biology Study Guide

## Cell Structure and Function
Cells are the basic units of life. All living organisms are composed of one or more cells.

### Prokaryotic vs Eukaryotic Cells:
- Prokaryotic: No nucleus, simple structure
- Eukaryotic: Has nucleus, complex organelles

### Key Organelles:
1. Nucleus - Contains genetic material
2. Mitochondria - Powerhouse of the cell
3. Ribosomes - Protein synthesis
4. Endoplasmic Reticulum - Protein and lipid synthesis

## Photosynthesis
The process by which plants convert light energy into chemical energy.

### Equation:
6CO2 + 6H2O + light energy → C6H12O6 + 6O2

### Stages:
1. Light-dependent reactions
2. Calvin cycle
    `.trim();
  }

  // Default mock text for unknown file types
  return `
# Study Material

This is a mock extraction of text content from an uploaded file.

## Main Topics Covered:
- Topic 1: Important concept with detailed explanation
- Topic 2: Another key concept with examples
- Topic 3: Additional information and insights

## Key Points:
- Point 1: Essential information
- Point 2: Critical understanding
- Point 3: Practical application

## Summary:
This document contains valuable study material that has been processed and analyzed for educational purposes.
  `.trim();
}

// Utility function to validate AI responses
export function validateAIRating(rating: any): rating is DocumentRating {
  return (
    typeof rating === 'object' &&
    typeof rating.score === 'number' &&
    rating.score >= 0 && rating.score <= 10 &&
    typeof rating.critique === 'string' &&
    typeof rating.breakdown === 'object' &&
    typeof rating.breakdown.clarity === 'number' &&
    typeof rating.breakdown.depth === 'number' &&
    typeof rating.breakdown.conciseness === 'number'
  );
}

export function validateFlowMap(flowMap: any): flowMap is FlowMap {
  return (
    typeof flowMap === 'object' &&
    Array.isArray(flowMap.tasks) &&
    flowMap.tasks.every((task: any) => 
      typeof task.task === 'string' &&
      typeof task.duration === 'number' &&
      task.duration > 0
    ) &&
    typeof flowMap.totalDuration === 'number' &&
    ['beginner', 'intermediate', 'advanced'].includes(flowMap.difficulty)
  );
}

export function validateQuiz(quiz: any): quiz is Quiz {
  return (
    typeof quiz === 'object' &&
    Array.isArray(quiz.questions) &&
    quiz.questions.every((q: any) =>
      typeof q.q === 'string' &&
      ['multiple_choice', 'short_answer', 'true_false'].includes(q.type) &&
      typeof q.answer === 'string'
    ) &&
    typeof quiz.totalQuestions === 'number' &&
    typeof quiz.estimatedTime === 'number'
  );
}
