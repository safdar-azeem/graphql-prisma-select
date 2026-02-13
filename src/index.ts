import {
  GraphQLResolveInfo,
  SelectionNode,
  Kind,
  FragmentDefinitionNode,
  FieldNode,
  SelectionSetNode,
} from 'graphql'

export interface PrismaSelectOptions {
  excludeFields?: string[]
}

/**
 * Extracts the requested fields from the GraphQL info object and converts them
 * into a Prisma `select` object.
 */
export const prismaSelect = (
  info: GraphQLResolveInfo | null | undefined,
  options: PrismaSelectOptions = {}
): Record<string, any> => {
  if (!info) return {}

  const { excludeFields = [] } = options

  // Helper to parse selections recursively
  const parseSelectionSet = (
    selectionSet: SelectionSetNode,
    fragments: Record<string, FragmentDefinitionNode>
  ): Record<string, any> => {
    const select: Record<string, any> = {}

    selectionSet.selections.forEach((selection) => {
      if (selection.kind === Kind.FIELD) {
        const fieldNode = selection as FieldNode
        const fieldName = fieldNode.name.value
        const aliasName = fieldNode.alias ? fieldNode.alias.value : fieldName

        // Skip excluded fields
        if (excludeFields.includes(fieldName) || fieldName === '__typename') {
          return
        }

        // Check if the field has a sub-selection (is an object/relation)
        if (fieldNode.selectionSet) {
          const nestedSelect = parseSelectionSet(fieldNode.selectionSet, fragments)

          // If nested select has keys, it's an object selection
          if (Object.keys(nestedSelect).length > 0) {
            select[fieldName] = { select: nestedSelect }
          } else {
            // If empty, it might be due to all sub-fields being excluded or just __typename
            // For Safety: If selectionSet exists but returns empty, we usually don't select it
            // OR select: true if it's JSON type.
            // But standard Prisma relation requires `select` or `include`.
            // Let's default to not including it if empty (avoids error on empty select object)
          }
        } else {
          // Primitive field
          select[fieldName] = true
        }
      } else if (selection.kind === Kind.FRAGMENT_SPREAD) {
        const fragmentName = selection.name.value
        const fragment = fragments[fragmentName]
        if (fragment) {
          const fragmentSelect = parseSelectionSet(fragment.selectionSet, fragments)
          Object.assign(select, fragmentSelect)
        }
      } else if (selection.kind === Kind.INLINE_FRAGMENT) {
        const fragmentSelect = parseSelectionSet(selection.selectionSet, fragments)
        Object.assign(select, fragmentSelect)
      }
    })

    return select
  }

  // 1. Get the main selection set from the info object
  // The first fieldNode is the root field being resolved
  const rootFieldNode = info.fieldNodes[0]
  if (!rootFieldNode || !rootFieldNode.selectionSet) return {}

  // 2. Build fragment map
  const fragments = info.fragments || {}

  // 3. Parse from root
  return parseSelectionSet(rootFieldNode.selectionSet, fragments)
}
