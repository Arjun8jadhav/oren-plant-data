import { useRouter } from "next/router";
import { useEffect } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { ROLES, hasRole } from "@/lib/roles";
import { api } from "@/utils/api";

export default function HomePage() {
	const router = useRouter();
	const me = api.session.me.useQuery();

	useEffect(() => {
		if (!me.isSuccess) {
			return;
		}
		if (!me.data) {
			void router.replace("/sign-in");
			return;
		}
		if (hasRole(me.data, ROLES.SUSTAINABILITY_HEAD)) {
			void router.replace("/dashboard");
		} else if (hasRole(me.data, ROLES.REVIEWER)) {
			void router.replace("/review");
		} else {
			void router.replace("/reporting");
		}
	}, [me.isSuccess, me.data, router]);

	return (
		<main className="flex min-h-screen items-center justify-center bg-surface-page p-8">
			<div className="flex w-full max-w-md flex-col gap-3" aria-busy>
				<Skeleton className="h-8 w-48" />
				<Skeleton className="h-4 w-72" />
			</div>
		</main>
	);
}
