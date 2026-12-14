// Vite turns `?worker&inline` imports into a Worker constructor with the script inlined.
declare module '*?worker&inline' {
  const WorkerConstructor: { new (options?: { name?: string }): Worker };
  export default WorkerConstructor;
}
