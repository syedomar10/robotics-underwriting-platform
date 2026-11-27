/** Loads and validates the registries in data/registry. Everything data-driven reads from here. */
import { z } from "zod";
import parametersJson from "../../data/registry/parameters.json";
import standardsJson from "../../data/registry/standards.json";
import supplierTypesJson from "../../data/registry/supplier-types.json";
import taxonomyJson from "../../data/registry/taxonomy.json";
import { ParameterDef, StandardDef, Taxonomy } from "./schema";

export const parameters = ParameterDef.array().parse(parametersJson);
export const taxonomy = Taxonomy.parse(taxonomyJson);
const standardsFile = z.object({ note: z.string(), regulation: z.object({ id: z.string(), title: z.string(), note: z.string() }), standards: StandardDef.array() }).parse(standardsJson);
export const standards = standardsFile.standards;
export const standardsNote = standardsFile.note;
export const regulation = standardsFile.regulation;
export const supplierTypes = z.object({ types: z.array(z.string()), bySupplier: z.record(z.string(), z.string()) }).parse(supplierTypesJson);

export const getParameter = (key: string) => parameters.find((p) => p.key === key);
export const getApplication = (id: string) => taxonomy.applications.find((a) => a.id === id);
export const getCategory = (id: string) => taxonomy.categories.find((c) => c.id === id);
export const getListingClass = (id: string) => taxonomy.listingClasses.find((c) => c.id === id);

/** Display name; falls back to the id so unknown values never crash a page. */
export const applicationLabel = (id: string) => getApplication(id)?.label.en ?? id.replaceAll("_", " ");
export const categoryLabel = (id: string) => getCategory(id)?.label.en ?? id.replaceAll("_", " ");
export const listingClassLabel = (id: string) => getListingClass(id)?.label.en ?? id.replaceAll("_", " ");

export const appliesTo = (param: { appliesTo: string[] }, category: string) => param.appliesTo.includes(category);
export const standardsFor = (category: string) => standards.filter((s) => s.appliesTo.includes(category));
