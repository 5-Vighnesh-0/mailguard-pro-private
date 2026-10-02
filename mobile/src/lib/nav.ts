import { router } from "expo-router";

export const openReport = (domain: string) => router.push({ pathname: "/results/[domain]", params: { domain } });
export const openLearn = (id: string) => router.push({ pathname: "/learn/[id]", params: { id } });
