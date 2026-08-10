export interface Machine {
  id: string;
  name: string;
  host: string;
  port: number;
  user: string;
  authType: "key" | "password" | "agent";
  authRef: string;
  tags: string[];
  workingDir?: string;
  poolSize: number;
  isDefault: boolean;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}
